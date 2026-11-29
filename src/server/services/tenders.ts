import "server-only";
import { sys, withUser, type Db } from "@/lib/db";
import { NotFoundError, ForbiddenError, ValidationError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";
import { TENDER_STATUSES, TENDER_STATUS_LABEL, TENDER_WORK_TYPE_LABEL, departmentOf, type TenderRequirement, type TenderStatus, type TenderWorkType } from "@/lib/tender-constants";
import { tenderSchema } from "@/lib/tender-schema";
import { assertPerm, type SessionUser } from "@/server/session-user";
import { diff, logActivity } from "@/server/activity";
import { canManageDepartment } from "@/server/services/departments";
import { createProjectFromTender } from "@/server/services/projects";

export type Tender = {
  id: string; code: string; name: string; location: string | null; clientName: string | null; sourcePerson: string | null;
  workType: TenderWorkType; workTypeOther: string | null; clientRequirement: TenderRequirement; clientRequirementOther: string | null;
  startDate: string | null; meetingsCount: number; meetingDates: string[]; meetingAmounts: string[]; finalisedDate: string | null; status: TenderStatus;
  remarks: string | null; actionNeeded: string | null; expectedCost: string | null; updatedAt: string; projectId: string | null;
};

const SORTS: Record<string, string> = {
  code: "t.code", name: "t.name", client: "t.client_name", location: "t.location", source: "t.source_person", type: "t.work_type",
  requirement: "t.client_requirement", start: "t.start_date", finalised: "t.finalised_date", status: "t.status", cost: "t.expected_cost",
  updated: "t.updated_at",
};
const SELECT = `select t.*, (select p.id from "proj-dashboard-projects" p where p.tender_id = t.id and p.deleted_at is null limit 1) as project_id from "proj-dashboard-tenders" t`;

function parse(raw: unknown) {
  const r = tenderSchema.safeParse(raw);
  if (!r.success) {
    const fe: Record<string, string> = {};
    r.error.issues.forEach((i) => (fe[String(i.path[0])] ??= i.message));
    throw new ValidationError("Please correct the highlighted fields.", fe);
  }
  const v = r.data;
  // keep exactly one date slot per meeting
  const dates = Array.from({ length: v.meetingsCount }, (_, i) => v.meetingDates[i] ?? "");
  const amounts = Array.from({ length: v.meetingsCount }, (_, i) => v.meetingAmounts[i] ?? "");
  return {
    ...v,
    meetingDates: dates,
    meetingAmounts: amounts,
    workTypeOther: v.workType === "other" ? v.workTypeOther : "",
    clientRequirementOther: v.clientRequirement === "other" ? v.clientRequirementOther : "",
  };
}

const nul = (s: string) => (s ? s : null);

function map(x: Record<string, unknown>): Tender {
  return {
    id: x.id as string, code: x.code as string, name: x.name as string, location: x.location as string | null, clientName: x.client_name as string | null,
    sourcePerson: x.source_person as string | null, workType: x.work_type as TenderWorkType, workTypeOther: x.work_type_other as string | null,
    clientRequirement: x.client_requirement as TenderRequirement, clientRequirementOther: x.client_requirement_other as string | null,
    startDate: x.start_date as string | null, meetingsCount: x.meetings_count as number,
    meetingDates: Array.isArray(x.meeting_dates) ? (x.meeting_dates as string[]) : [],
    meetingAmounts: Array.isArray(x.meeting_amounts) ? (x.meeting_amounts as string[]) : [], finalisedDate: x.finalised_date as string | null,
    status: x.status as TenderStatus, remarks: x.remarks as string | null, actionNeeded: x.action_needed as string | null,
    expectedCost: x.expected_cost === null || x.expected_cost === undefined ? null : String(x.expected_cost), updatedAt: x.updated_at as string,
    projectId: (x.project_id as string | null) ?? null,
  };
}

/** The editable fields of a stored tender, in the same shape and spelling as the form input (for audit diffs). */
function comparable(t: Tender) {
  return {
    name: t.name, location: t.location ?? "", clientName: t.clientName ?? "", sourcePerson: t.sourcePerson ?? "", workType: t.workType,
    workTypeOther: t.workTypeOther ?? "", clientRequirement: t.clientRequirement, clientRequirementOther: t.clientRequirementOther ?? "",
    startDate: t.startDate ?? "", meetingsCount: t.meetingsCount, meetingDates: t.meetingDates.join(", "), meetingAmounts: t.meetingAmounts.map((a) => (a === "" ? "" : String(Number(a)))).join(", "), finalisedDate: t.finalisedDate ?? "",
    status: t.status, remarks: t.remarks ?? "", actionNeeded: t.actionNeeded ?? "", expectedCost: t.expectedCost === null ? "" : String(Number(t.expectedCost)),
  };
}
function incoming(i: ReturnType<typeof parse>) {
  return {
    name: i.name, location: i.location, clientName: i.clientName, sourcePerson: i.sourcePerson, workType: i.workType, workTypeOther: i.workTypeOther,
    clientRequirement: i.clientRequirement, clientRequirementOther: i.clientRequirementOther, startDate: i.startDate, meetingsCount: i.meetingsCount,
    meetingDates: i.meetingDates.join(", "), meetingAmounts: i.meetingAmounts.map((a) => (a === "" ? "" : String(Number(a)))).join(", "), finalisedDate: i.finalisedDate, status: i.status, remarks: i.remarks, actionNeeded: i.actionNeeded,
    expectedCost: i.expectedCost === "" ? "" : String(Number(i.expectedCost)),
  };
}

function assertView(user: SessionUser) {
  if (!hasPerm(user, PERMS.tenderView) && !hasPerm(user, PERMS.tenderManage)) throw new ForbiddenError();
}

export async function listTenders(user: SessionUser, opts: { q?: string; status?: string; page: number; pageSize: number; sort: string; dir: "asc" | "desc" }) {
  assertView(user);
  const where: string[] = [];
  const params: unknown[] = [];
  const q = opts.q?.trim();
  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    const p = `$${params.length}`;
    where.push(`(t.code ilike ${p} or t.name ilike ${p} or t.client_name ilike ${p} or t.location ilike ${p} or t.source_person ilike ${p})`);
  }
  if (opts.status && (TENDER_STATUSES as readonly string[]).includes(opts.status)) {
    params.push(opts.status);
    where.push(`t.status = $${params.length}`);
  }
  const w = where.length ? `where ${where.join(" and ")}` : "";
  const order = `${SORTS[opts.sort] ?? SORTS.updated} ${opts.dir === "asc" ? "asc" : "desc"} nulls last, t.code desc`;
  return withUser(user.id, async (db) => {
    const total = (await db.query(`select count(*)::int as n from "proj-dashboard-tenders" t ${w}`, params)).rows[0].n as number;
    const rows = (await db.query(`${SELECT} ${w} order by ${order} limit ${opts.pageSize} offset ${(opts.page - 1) * opts.pageSize}`, params)).rows;
    return { items: rows.map(map), total, page: opts.page, pageSize: opts.pageSize };
  });
}

export async function getTender(user: SessionUser, id: string): Promise<Tender> {
  assertView(user);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new NotFoundError();
  return withUser(user.id, async (db) => {
    const r = (await db.query(`${SELECT} where t.id = $1`, [id])).rows[0];
    if (!r) throw new NotFoundError();
    return map(r);
  });
}

/** Next code for the current year: PHEPPL-26-001, PHEPPL-26-002 … (numbering restarts every year). */
async function nextCode(db: Db) {
  await db.query(`select pg_advisory_xact_lock(hashtext('proj-dashboard-tender-code'))`);
  const yy = String(new Date().getFullYear()).slice(-2);
  const prefix = `PHEPPL-${yy}-`;
  const r = await db.query(
    `select coalesce(max(substring(code from '[0-9]+$')::int), 0) + 1 as n from "proj-dashboard-tenders" where code like $1`,
    [`${prefix}%`],
  );
  return `${prefix}${String(r.rows[0].n).padStart(3, "0")}`;
}

/** Marking a record Won creates its project (once). Runs in the same transaction as the save, so both succeed or neither does. */
async function ensureProject(db: Db, user: SessionUser, t: { id: string; code: string }, i: ReturnType<typeof parse>) {
  if (i.status !== "won") return null;
  const exists = (await db.query(`select 1 from "proj-dashboard-projects" where tender_id = $1`, [t.id])).rowCount > 0;
  if (exists) return null;
  const category = i.workType === "other" ? i.workTypeOther : TENDER_WORK_TYPE_LABEL[i.workType];
  const p = await createProjectFromTender(db, user, {
    id: t.id, code: t.code, name: i.name, clientName: i.clientName, location: i.location, category, startDate: i.startDate, remarks: i.remarks,
  });
  await logActivity(db, user, {
    action: "tender.project_created", entityType: "tender", entityId: t.id, projectId: p.id,
    summary: `Tender ${t.code} marked Won – project ${p.code} created automatically`,
  });
  return p;
}

export async function createTender(user: SessionUser, raw: unknown) {
  assertPerm(user, PERMS.tenderManage);
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const code = await nextCode(db);
    const r = await db.query(
      `insert into "proj-dashboard-tenders" (code, name, location, client_name, source_person, work_type, work_type_other, client_requirement, client_requirement_other,
                                             start_date, meetings_count, meeting_dates, finalised_date, status, remarks, action_needed, expected_cost, created_by, updated_by, meeting_amounts)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16,$17,$18,$18,$19::jsonb) returning id`,
      [code, i.name, nul(i.location), nul(i.clientName), nul(i.sourcePerson), i.workType, nul(i.workTypeOther), i.clientRequirement, nul(i.clientRequirementOther),
       nul(i.startDate), i.meetingsCount, JSON.stringify(i.meetingDates), nul(i.finalisedDate), i.status, nul(i.remarks), nul(i.actionNeeded), nul(i.expectedCost), user.id,
       JSON.stringify(i.meetingAmounts)],
    );
    const id = r.rows[0].id as string;
    await logActivity(db, user, { action: "tender.create", entityType: "tender", entityId: id, summary: `Created tender ${code} – ${i.name}`, next: incoming(i) });
    const project = await ensureProject(db, user, { id, code }, i);
    return { id, code, projectCode: project?.code ?? null };
  });
}

export async function updateTender(user: SessionUser, id: string, raw: unknown) {
  assertPerm(user, PERMS.tenderManage);
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const row = (await db.query(`${SELECT} where t.id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    const u = await db.query(
      `update "proj-dashboard-tenders" set name=$2, location=$3, client_name=$4, source_person=$5, work_type=$6, work_type_other=$7,
              client_requirement=$8, client_requirement_other=$9, start_date=$10, meetings_count=$11, meeting_dates=$12::jsonb, finalised_date=$13,
              status=$14, remarks=$15, action_needed=$16, expected_cost=$17, updated_by=$18, meeting_amounts=$19::jsonb where id=$1`,
      [id, i.name, nul(i.location), nul(i.clientName), nul(i.sourcePerson), i.workType, nul(i.workTypeOther), i.clientRequirement, nul(i.clientRequirementOther),
       nul(i.startDate), i.meetingsCount, JSON.stringify(i.meetingDates), nul(i.finalisedDate), i.status, nul(i.remarks), nul(i.actionNeeded), nul(i.expectedCost), user.id,
       JSON.stringify(i.meetingAmounts)],
    );
    if (u.rowCount === 0) throw new ForbiddenError();
    const d = diff(comparable(cur), incoming(i));
    if (d.changed.length)
      await logActivity(db, user, {
        action: cur.status !== i.status ? "tender.status_change" : "tender.update", entityType: "tender", entityId: id,
        summary: `Updated tender ${cur.code} – ${i.name} (${d.changed.join(", ")})`, previous: d.previous, next: d.next,
      });
    const project = await ensureProject(db, user, { id, code: cur.code }, i);
    return { id, projectCode: project?.code ?? null };
  });
}

/**
 * Status change by a Design / Production user. They may change nothing else on the record, so this runs as the trusted
 * connection (RLS only lets tender.manage update tenders) after checking the department permission for this record.
 */
export async function changeTenderStatusForDepartment(user: SessionUser, id: string, status: string) {
  if (!(TENDER_STATUSES as readonly string[]).includes(status)) throw new ValidationError("Choose a valid status.");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new NotFoundError();
  return sys(async (db) => {
    {
      const row = (await db.query(`${SELECT} where t.id = $1 for update of t`, [id])).rows[0];
      if (!row) throw new NotFoundError();
      const cur = map(row);
      if (!canManageDepartment(user, departmentOf(cur.workType))) throw new ForbiddenError("You do not have permission to change the status of this record.");
      let projectCode: string | null = null;
      if (cur.status !== status) {
        await db.query(`update "proj-dashboard-tenders" set status = $2, updated_by = $3 where id = $1`, [id, status, user.id]);
        await logActivity(db, user, {
          action: "tender.status_change", entityType: "tender", entityId: id,
          summary: `Status of ${cur.code} – ${cur.name} changed from ${TENDER_STATUS_LABEL[cur.status]} to ${TENDER_STATUS_LABEL[status as TenderStatus]} (Design / Production)`,
          previous: { status: cur.status }, next: { status },
        });
        const exists = (await db.query(`select 1 from "proj-dashboard-projects" where tender_id = $1`, [id])).rowCount > 0;
        if (status === "won" && !exists) {
          const category = cur.workType === "other" ? cur.workTypeOther : TENDER_WORK_TYPE_LABEL[cur.workType];
          const p = await createProjectFromTender(db, user, {
            id, code: cur.code, name: cur.name, clientName: cur.clientName ?? "", location: cur.location ?? "", category: category ?? "", startDate: cur.startDate ?? "", remarks: cur.remarks ?? "",
          });
          projectCode = p.code;
          await logActivity(db, user, {
            action: "tender.project_created", entityType: "tender", entityId: id, projectId: p.id,
            summary: `Tender ${cur.code} marked Won – project ${p.code} created automatically`,
          });
        }
      }
      return { id, projectCode };
    }
  });
}

export async function deleteTender(user: SessionUser, id: string) {
  assertPerm(user, PERMS.tenderManage);
  return withUser(user.id, async (db) => {
    const row = (await db.query(`${SELECT} where t.id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    const d = await db.query(`delete from "proj-dashboard-tenders" where id = $1`, [id]);
    if (d.rowCount === 0) throw new ForbiddenError();
    await logActivity(db, user, {
      action: "tender.delete", entityType: "tender", entityId: id, summary: `Deleted tender ${cur.code} – ${cur.name}`,
      previous: comparable(cur),
    });
  });
}
