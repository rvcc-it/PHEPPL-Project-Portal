import "server-only";
import { withUser, type Db } from "@/lib/db";
import { NotFoundError, ForbiddenError, ValidationError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";
import { TENDER_STATUSES, TENDER_STATUS_LABEL, TENDER_WORK_TYPE_LABEL, MIN_PROFIT_MARGIN, contractValue, expectedCostFrom, needsApproval, type ApprovalStatus, type Department, type Holder, type StageStatus, type StageTask, type TenderRequirement, type TenderStatus, type TenderWorkType } from "@/lib/tender-constants";
import { tenderSchema } from "@/lib/tender-schema";
import { assertPerm, type SessionUser } from "@/server/session-user";
import { diff, logActivity, notifyUsers, permissionAudience } from "@/server/activity";
import { createProjectFromTender } from "@/server/services/projects";

export type Tender = {
  id: string; code: string; name: string; location: string | null; clientName: string | null; sourcePerson: string | null;
  workType: TenderWorkType; workTypeOther: string | null; clientRequirement: TenderRequirement; clientRequirementOther: string | null;
  startDate: string | null; meetingsCount: number; meetingDates: string[]; meetingAmounts: string[]; finalisedDate: string | null; status: TenderStatus;
  remarks: string | null; actionNeeded: string | null; expectedCost: string | null; profitMargin: string | null; quotationRefNo: string | null;
  approvalStatus: ApprovalStatus | null; approvalBy: string | null; approvalAt: string | null; approvalRemarks: string | null; updatedAt: string; projectId: string | null;
  /** who holds the record now: marketing | design | production */
  currentDepartment: Holder;
  /** when / from which department the record was last returned to Marketing */
  returnedAt: string | null;
  returnedFrom: Department | null;
  /** status + tasks done of each department's latest action (production: only once the record was sent there) */
  designUpdate: StageSummary;
  productionUpdate: StageSummary | null;
};
export type StageSummary = { status: StageStatus; tasks: StageTask[] };

const SORTS: Record<string, string> = {
  code: "t.code", name: "t.name", client: "t.client_name", location: "t.location", source: "t.source_person", quotation: "t.quotation_ref_no", type: "t.work_type",
  requirement: "t.client_requirement", start: "t.start_date", finalised: "t.finalised_date", status: "t.status", cost: "t.expected_cost",
  updated: "t.updated_at", holder: "t.current_department",
};
// latest action (stage) of a department: the one for the current meeting; missing row = still Pending
const stageOf = (dept: string) => `(select jsonb_build_object('status', s.status, 'tasks', s.tasks) from "proj-dashboard-tender-stages" s
   where s.tender_id = t.id and s.department = '${dept}' and s.stage_no = greatest(1, t.meetings_count)) as ${dept}_stage`;
const SELECT = `select t.*, (select u.full_name from "proj-dashboard-users" u where u.id = t.approval_by) as approval_by_name, (select p.id from "proj-dashboard-projects" p where p.tender_id = t.id and p.deleted_at is null limit 1) as project_id,
  ${stageOf("design")}, ${stageOf("production")} from "proj-dashboard-tenders" t`;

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
  const cost = expectedCostFrom(contractValue(amounts, v.meetingsCount), v.profitMargin); // calculated, never typed in
  return {
    ...v,
    expectedCost: cost === null ? "" : cost.toFixed(2),
    meetingDates: dates,
    meetingAmounts: amounts,
    workTypeOther: v.workType === "other" ? v.workTypeOther : "",
    clientRequirementOther: v.clientRequirement === "other" ? v.clientRequirementOther : "",
  };
}

const nul = (s: string) => (s ? s : null);

function summary(v: unknown): StageSummary {
  const o = (v ?? {}) as { status?: StageStatus; tasks?: StageTask[] };
  return { status: o.status ?? "pending", tasks: o.tasks ?? [] };
}

function map(x: Record<string, unknown>): Tender {
  return {
    id: x.id as string, code: x.code as string, name: x.name as string, location: x.location as string | null, clientName: x.client_name as string | null,
    sourcePerson: x.source_person as string | null, workType: x.work_type as TenderWorkType, workTypeOther: x.work_type_other as string | null,
    clientRequirement: x.client_requirement as TenderRequirement, clientRequirementOther: x.client_requirement_other as string | null,
    startDate: x.start_date as string | null, meetingsCount: x.meetings_count as number,
    meetingDates: Array.isArray(x.meeting_dates) ? (x.meeting_dates as string[]) : [],
    meetingAmounts: Array.isArray(x.meeting_amounts) ? (x.meeting_amounts as string[]) : [], finalisedDate: x.finalised_date as string | null,
    status: x.status as TenderStatus, remarks: x.remarks as string | null, actionNeeded: x.action_needed as string | null,
    expectedCost: x.expected_cost === null || x.expected_cost === undefined ? null : String(x.expected_cost),
    quotationRefNo: (x.quotation_ref_no as string | null) ?? null,
    profitMargin: x.profit_margin === null || x.profit_margin === undefined ? null : String(Number(x.profit_margin)),
    approvalStatus: (x.approval_status as ApprovalStatus | null) ?? null, approvalBy: (x.approval_by_name as string | null) ?? null,
    approvalAt: x.approval_at ? new Date(x.approval_at as string).toISOString() : null, approvalRemarks: (x.approval_remarks as string | null) ?? null, updatedAt: x.updated_at as string,
    projectId: (x.project_id as string | null) ?? null,
    currentDepartment: x.current_department as Holder,
    returnedAt: x.returned_at ? new Date(x.returned_at as string).toISOString() : null,
    returnedFrom: (x.returned_from as Department | null) ?? null,
    designUpdate: summary(x.design_stage),
    productionUpdate: x.sent_to_production_at ? summary(x.production_stage) : null,
  };
}

/** The editable fields of a stored tender, in the same shape and spelling as the form input (for audit diffs). */
function comparable(t: Tender) {
  return {
    name: t.name, location: t.location ?? "", clientName: t.clientName ?? "", sourcePerson: t.sourcePerson ?? "", workType: t.workType,
    workTypeOther: t.workTypeOther ?? "", clientRequirement: t.clientRequirement, clientRequirementOther: t.clientRequirementOther ?? "", quotationRefNo: t.quotationRefNo ?? "",
    startDate: t.startDate ?? "", meetingsCount: t.meetingsCount, meetingDates: t.meetingDates.join(", "), meetingAmounts: t.meetingAmounts.map((a) => (a === "" ? "" : String(Number(a)))).join(", "), finalisedDate: t.finalisedDate ?? "",
    status: t.status, remarks: t.remarks ?? "", actionNeeded: t.actionNeeded ?? "", expectedCost: t.expectedCost === null ? "" : String(Number(t.expectedCost)), profitMargin: t.profitMargin ?? "",
  };
}
function incoming(i: ReturnType<typeof parse>) {
  return {
    name: i.name, location: i.location, clientName: i.clientName, sourcePerson: i.sourcePerson, workType: i.workType, workTypeOther: i.workTypeOther,
    clientRequirement: i.clientRequirement, clientRequirementOther: i.clientRequirementOther, quotationRefNo: i.quotationRefNo, startDate: i.startDate, meetingsCount: i.meetingsCount,
    meetingDates: i.meetingDates.join(", "), meetingAmounts: i.meetingAmounts.map((a) => (a === "" ? "" : String(Number(a)))).join(", "), finalisedDate: i.finalisedDate, status: i.status, remarks: i.remarks, actionNeeded: i.actionNeeded,
    expectedCost: i.expectedCost === "" ? "" : String(Number(i.expectedCost)), profitMargin: i.profitMargin === "" ? "" : String(Number(i.profitMargin)),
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
    where.push(`(t.code ilike ${p} or t.name ilike ${p} or t.client_name ilike ${p} or t.location ilike ${p} or t.source_person ilike ${p} or t.quotation_ref_no ilike ${p})`);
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
  const low = needsApproval(i.profitMargin);
  if (low && i.status === "won") throw new ValidationError("Please correct the highlighted fields.", { status: APPROVAL_NEEDED_MSG });
  return withUser(user.id, async (db) => {
    const code = await nextCode(db);
    const r = await db.query(
      `insert into "proj-dashboard-tenders" (code, name, location, client_name, source_person, work_type, work_type_other, client_requirement, client_requirement_other,
                                             start_date, meetings_count, meeting_dates, finalised_date, status, remarks, action_needed, expected_cost, created_by, updated_by, meeting_amounts, profit_margin, approval_status, quotation_ref_no)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16,$17,$18,$18,$19::jsonb,$20,$21,$22) returning id`,
      [code, i.name, nul(i.location), nul(i.clientName), nul(i.sourcePerson), i.workType, nul(i.workTypeOther), i.clientRequirement, nul(i.clientRequirementOther),
       nul(i.startDate), i.meetingsCount, JSON.stringify(i.meetingDates), nul(i.finalisedDate), i.status, nul(i.remarks), nul(i.actionNeeded), nul(i.expectedCost), user.id,
       JSON.stringify(i.meetingAmounts), nul(i.profitMargin), low ? "pending" : null, nul(i.quotationRefNo)],
    );
    const id = r.rows[0].id as string;
    await logActivity(db, user, { action: "tender.create", entityType: "tender", entityId: id, summary: `Created tender ${code} – ${i.name}`, next: incoming(i) });
    await notifyUsers(db, user, await permissionAudience(db, [PERMS.designManage, PERMS.designView]), {
      type: "tender.workflow", title: "New record for Design", body: `${code} – ${i.name}`, link: "/design",
    });
    if (low) await requestApproval(db, user, { id, code, name: i.name }, i.profitMargin);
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
    // A new or changed meeting (date / quotation) sends the record back to Design for the next approval stage.
    const meetingsChanged =
      cur.meetingsCount !== i.meetingsCount ||
      cur.meetingDates.join(",") !== i.meetingDates.join(",") ||
      cur.meetingAmounts.map((a) => (a === "" ? "" : String(Number(a)))).join(",") !== i.meetingAmounts.map((a) => (a === "" ? "" : String(Number(a)))).join(",");
    // A record that has just been marked Won goes to Design, which is where it is later sent on to Production.
    const becameWon = i.status === "won" && cur.status !== "won" && cur.currentDepartment === "marketing";
    const reopen = becameWon || (meetingsChanged && i.meetingsCount > 0 && i.status !== "won" && i.status !== "lost" && cur.currentDepartment !== "design");
    // Below the threshold the record needs a decision: it goes back to Pending whenever the margin or the amounts change.
    const low = needsApproval(i.profitMargin);
    const moneyChanged = (cur.profitMargin ?? "") !== (i.profitMargin === "" ? "" : String(Number(i.profitMargin))) || Number(cur.expectedCost ?? 0) !== Number(i.expectedCost || 0);
    const approval: ApprovalStatus | null = !low ? null : cur.approvalStatus && !moneyChanged ? cur.approvalStatus : "pending";
    if (low && i.status === "won" && cur.status !== "won" && approval !== "approved") throw new ValidationError("Please correct the highlighted fields.", { status: APPROVAL_NEEDED_MSG });
    const u = await db.query(
      `update "proj-dashboard-tenders" set name=$2, location=$3, client_name=$4, source_person=$5, work_type=$6, work_type_other=$7,
              client_requirement=$8, client_requirement_other=$9, start_date=$10, meetings_count=$11, meeting_dates=$12::jsonb, finalised_date=$13,
              status=$14, remarks=$15, action_needed=$16, expected_cost=$17, updated_by=$18, meeting_amounts=$19::jsonb,
              current_department = case when $20::boolean then 'design' else current_department end, profit_margin=$21,
              approval_status=$22,
              approval_by = case when approval_status is not distinct from $22 then approval_by end,
              approval_at = case when approval_status is not distinct from $22 then approval_at end,
              approval_remarks = case when approval_status is not distinct from $22 then approval_remarks end, quotation_ref_no=$23 where id=$1`,
      [id, i.name, nul(i.location), nul(i.clientName), nul(i.sourcePerson), i.workType, nul(i.workTypeOther), i.clientRequirement, nul(i.clientRequirementOther),
       nul(i.startDate), i.meetingsCount, JSON.stringify(i.meetingDates), nul(i.finalisedDate), i.status, nul(i.remarks), nul(i.actionNeeded), nul(i.expectedCost), user.id,
       JSON.stringify(i.meetingAmounts), reopen, nul(i.profitMargin), approval, nul(i.quotationRefNo)],
    );
    if (u.rowCount === 0) throw new ForbiddenError();
    if (reopen) {
      await logActivity(db, user, {
        action: "tender.handoff", entityType: "tender", entityId: id, previous: { department: cur.currentDepartment }, next: { department: "design" },
        summary: `${cur.code} – ${i.name} sent to Design (${becameWon ? "marked Won" : `meeting ${i.meetingsCount} update`})`,
      });
      await notifyUsers(db, user, await permissionAudience(db, [PERMS.designManage, PERMS.designView]), {
        type: "tender.workflow", title: becameWon ? "Won tender – ready for Design" : "Meeting update – Design action needed", body: `${cur.code} – ${i.name}${becameWon ? "" : ` (meeting ${i.meetingsCount})`}`, link: "/design",
      });
    }
    if (approval === "pending" && cur.approvalStatus !== "pending") await requestApproval(db, user, { id, code: cur.code, name: i.name }, i.profitMargin);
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

const APPROVAL_NEEDED_MSG = `Profit margin is below ${MIN_PROFIT_MARGIN}%: management approval is required before this record can be marked Won.`;

/** Tell management that a record with a low profit margin is waiting for their decision. */
async function requestApproval(db: Db, user: SessionUser, t: { id: string; code: string; name: string }, margin: string) {
  await logActivity(db, user, {
    action: "tender.approval_requested", entityType: "tender", entityId: t.id,
    summary: `${t.code} – ${t.name}: profit margin ${Number(margin)}% is below ${MIN_PROFIT_MARGIN}% – management approval requested`,
  });
  await notifyUsers(db, user, await permissionAudience(db, [PERMS.tenderApprove]), {
    type: "tender.approval", title: "Approval needed – low profit margin", body: `${t.code} – ${t.name} (margin ${Number(margin)}%)`, link: "/marketing",
  });
}

/** Management approves or rejects a record whose profit margin is below the threshold. The database function re-checks the permission. */
export async function decideApproval(user: SessionUser, id: string, decision: string, remarks: string) {
  assertPerm(user, PERMS.tenderApprove, "Only management can approve or reject a tender.");
  if (decision !== "approved" && decision !== "rejected") throw new ValidationError("Choose Approve or Reject.");
  const note = remarks.trim().slice(0, 1000);
  if (decision === "rejected" && !note) throw new ValidationError("Please give a reason for rejecting.", { remarks: "A reason is required" });
  return withUser(user.id, async (db) => {
    const row = (await db.query(`${SELECT} where t.id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    if (!cur.approvalStatus) throw new ValidationError("This record does not need approval.");
    await db.query(`select app_tender_decide($1, $2, $3)`, [id, decision, note]);
    await logActivity(db, user, {
      action: "tender.approval_decision", entityType: "tender", entityId: id,
      summary: `${cur.code} – ${cur.name}: low-margin (${cur.profitMargin}%) ${decision === "approved" ? "approved" : "rejected"} by management${note ? ` – ${note}` : ""}`,
      previous: { approval: cur.approvalStatus }, next: { approval: decision },
    });
    await notifyUsers(db, user, await permissionAudience(db, [PERMS.tenderManage]), {
      type: "tender.approval", title: decision === "approved" ? "Tender approved by management" : "Tender rejected by management",
      body: `${cur.code} – ${cur.name}${note ? `: ${note}` : ""}`, link: "/marketing",
    });
    return { id };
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
