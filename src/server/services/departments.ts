import "server-only";
import crypto from "node:crypto";
import { withUser, type Db, type Row } from "@/lib/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";
import {
  HOLDER_LABEL, MAX_TENDER_FILE_BYTES, STAGE_PROGRESS, STAGE_STATUSES, STAGE_TASKS, STAGE_STATUS_LABEL, TENDER_FILE_EXTENSIONS, TENDER_STATUSES, stageCount, stageHeading,
  type Department, type Holder, type StageStatus, type StageTask, type TenderStatus, type TenderWorkType,
} from "@/lib/tender-constants";
import { getStorage } from "@/server/storage";
import { logActivity, notifyUsers, permissionAudience } from "@/server/activity";
import { deleteStoredFiles } from "@/server/cleanup";
import type { SessionUser } from "@/server/session-user";

const VIEW = { design: PERMS.designView, production: PERMS.productionView } as const;
const MANAGE = { design: PERMS.designManage, production: PERMS.productionManage } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Design sees every record; Production only sees a record once Marketing has sent it there. */
const SCOPE: Record<Department, string> = { design: "true", production: "t.sent_to_production_at is not null" };
const AUDIENCE_CODES: Record<Holder, string[]> = {
  marketing: [PERMS.tenderManage, PERMS.tenderView],
  design: [PERMS.designManage, PERMS.designView],
  production: [PERMS.productionManage, PERMS.productionView],
};
const HOLDER_LINK: Record<Holder, string> = { marketing: "/marketing", design: "/design", production: "/production" };

export const canViewDepartment = (u: SessionUser, d: Department) => hasPerm(u, VIEW[d]) || hasPerm(u, MANAGE[d]);
export const canManageDepartment = (u: SessionUser, d: Department) => hasPerm(u, MANAGE[d]);
function assertView(u: SessionUser, d: Department) {
  if (!canViewDepartment(u, d)) throw new ForbiddenError();
}

export type Stage = { stageNo: number; status: StageStatus; remarks: string | null; tasks: StageTask[]; progress: number };
export type DeptRecord = {
  id: string; code: string; name: string; sourcePerson: string | null; workType: TenderWorkType; workTypeOther: string | null;
  startDate: string | null; finalisedDate: string | null; status: TenderStatus; linkCount: number;
  remarks: string | null; actionNeeded: string | null;
  currentDepartment: Holder; meetingsCount: number; meetingDates: string[]; stages: Stage[];
};
export type DeptLink = { id: string; title: string; url: string; addedAt: string; addedBy: string | null };
export type DeptFile = { id: string; fileName: string; size: number; uploadedAt: string; uploadedBy: string | null };

const SORTS: Record<string, string> = {
  code: "t.code", name: "t.name", source: "t.source_person", type: "t.work_type", start: "t.start_date", finalised: "t.finalised_date",
  status: "t.status", links: "link_count", updated: "t.updated_at", holder: "t.current_department", meetings: "t.meetings_count",
};

/** Fills in the stages that have no row yet (they are Pending) so there is exactly one per meeting. */
function fillStages(rows: Row[], meetings: number): Stage[] {
  return Array.from({ length: stageCount(meetings) }, (_, i) => {
    const r = rows.find((x) => x.stage_no === i + 1);
    return { stageNo: i + 1, status: r?.status ?? "pending", remarks: r?.remarks ?? null, tasks: (r?.tasks ?? []) as StageTask[], progress: r?.progress ?? 0 };
  });
}

export async function listDepartment(
  user: SessionUser, dept: Department,
  opts: { q?: string; status?: string; page: number; pageSize: number; sort: string; dir: "asc" | "desc" },
) {
  assertView(user, dept);
  const params: unknown[] = [dept];
  const where = [SCOPE[dept]];
  const q = opts.q?.trim();
  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    where.push(`(t.code ilike $${params.length} or t.name ilike $${params.length} or t.source_person ilike $${params.length})`);
  }
  if (opts.status && (TENDER_STATUSES as readonly string[]).includes(opts.status)) {
    params.push(opts.status);
    where.push(`t.status = $${params.length}`);
  }
  const order = `${SORTS[opts.sort] ?? SORTS.updated} ${opts.dir === "asc" ? "asc" : "desc"} nulls last, t.code desc`;
  return withUser(user.id, async (db) => {
    const r = await db.query(
      `select t.id, t.code, t.name, t.source_person, t.work_type, t.work_type_other, t.start_date, t.finalised_date, t.status,
              t.current_department, t.meetings_count, t.meeting_dates, t.remarks, t.action_needed,
              (select count(*)::int from "proj-dashboard-tender-links" l where l.tender_id = t.id and l.department = $1) as link_count,
              count(*) over()::int as total
         from "proj-dashboard-tenders" t where ${where.join(" and ")}
        order by ${order} limit ${opts.pageSize} offset ${(opts.page - 1) * opts.pageSize}`,
      params,
    );
    const ids = r.rows.map((x) => x.id as string);
    const st = ids.length
      ? (await db.query(`select tender_id, stage_no, status, remarks, tasks, progress from "proj-dashboard-tender-stages" where department = $1 and tender_id = any($2::uuid[])`, [dept, ids])).rows
      : [];
    const items: DeptRecord[] = r.rows.map((x) => ({
      id: x.id, code: x.code, name: x.name, sourcePerson: x.source_person, workType: x.work_type, workTypeOther: x.work_type_other,
      startDate: x.start_date, finalisedDate: x.finalised_date, status: x.status, linkCount: x.link_count, remarks: x.remarks, actionNeeded: x.action_needed,
      currentDepartment: x.current_department, meetingsCount: x.meetings_count, meetingDates: Array.isArray(x.meeting_dates) ? x.meeting_dates : [],
      stages: fillStages(st.filter((s) => s.tender_id === x.id), x.meetings_count),
    }));
    return { items, total: r.rows[0]?.total ?? 0, page: opts.page, pageSize: opts.pageSize };
  });
}

/** Loads a record; RLS makes this a 404 for anyone without access. */
async function loadRecord(db: Db, tenderId: string) {
  if (!UUID.test(tenderId)) throw new NotFoundError();
  const r = (await db.query(`select id, code, name, current_department, meetings_count, status from "proj-dashboard-tenders" where id = $1`, [tenderId])).rows[0];
  if (!r) throw new NotFoundError();
  return { status: r.status as string, id: r.id as string, code: r.code as string, name: r.name as string, holder: r.current_department as Holder, meetings: r.meetings_count as number };
}

export async function listFiles(user: SessionUser, tenderId: string, dept: Department): Promise<{ code: string; name: string; department: Department; canManage: boolean; files: DeptFile[] }> {
  assertView(user, dept);
  return withUser(user.id, async (db) => {
    const t = await loadRecord(db, tenderId);
    const rows = (await db.query(
      `select f.id, f.file_name, f.file_size, f.created_at, u.full_name as uploader
         from "proj-dashboard-tender-files" f left join "proj-dashboard-users" u on u.id = f.uploaded_by
        where f.tender_id = $1 and f.department = $2 order by f.created_at desc`,
      [tenderId, dept],
    )).rows;
    return {
      code: t.code, name: t.name, department: dept, canManage: canManageDepartment(user, dept),
      files: rows.map((x) => ({ id: x.id, fileName: x.file_name, size: Number(x.file_size), uploadedAt: x.created_at, uploadedBy: x.uploader })),
    };
  });
}

// ---------------------------------------------------------------- shared-drive links (OneDrive, Google Drive, ...)
const MAX_LINKS = 30;

/** Only https links are accepted (never javascript:, data:, file: ...). */
export function parseLink(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new ValidationError("Enter a valid link, for example https://drive.google.com/…");
  }
  if (u.protocol !== "https:" || !u.hostname.includes(".") || u.username || u.password) throw new ValidationError("Only secure https:// links are allowed.");
  return u;
}

export async function listLinks(user: SessionUser, tenderId: string, dept: Department) {
  assertView(user, dept);
  return withUser(user.id, async (db) => {
    const t = await loadRecord(db, tenderId);
    const rows = (await db.query(
      `select l.id, l.title, l.url, l.created_at, u.full_name as author
         from "proj-dashboard-tender-links" l left join "proj-dashboard-users" u on u.id = l.created_by
        where l.tender_id = $1 and l.department = $2 order by l.created_at desc`,
      [tenderId, dept],
    )).rows;
    return {
      code: t.code, name: t.name, department: dept, canManage: canManageDepartment(user, dept),
      links: rows.map((x): DeptLink => ({ id: x.id, title: x.title, url: x.url, addedAt: x.created_at, addedBy: x.author })),
    };
  });
}

export async function addLink(user: SessionUser, tenderId: string, dept: Department, input: { title: string; url: string }) {
  if (!canManageDepartment(user, dept)) throw new ForbiddenError("You do not have permission to add links for this department.");
  const u = parseLink(input.url);
  if (input.url.trim().length > 2000) throw new ValidationError("The link is too long.");
  const title = input.title.trim().slice(0, 200) || u.hostname.replace(/^www\./, "");
  return withUser(user.id, async (db) => {
    const t = await loadRecord(db, tenderId);
    const n = (await db.query(`select count(*)::int as n from "proj-dashboard-tender-links" where tender_id = $1 and department = $2`, [tenderId, dept])).rows[0].n as number;
    if (n >= MAX_LINKS) throw new ValidationError(`A record can have at most ${MAX_LINKS} links.`);
    const r = await db.query(
      `insert into "proj-dashboard-tender-links" (tender_id, department, title, url, created_by) values ($1,$2,$3,$4,$5) returning id`,
      [tenderId, dept, title, input.url.trim(), user.id],
    );
    await logActivity(db, user, {
      action: "tender.link_add", entityType: "tender", entityId: tenderId,
      summary: `Added link "${title}" to ${t.code} – ${t.name} (${dept === "design" ? "Design" : "Production"} Department)`,
    });
    return { id: r.rows[0].id as string };
  });
}

export async function deleteLink(user: SessionUser, linkId: string) {
  if (!UUID.test(linkId)) throw new NotFoundError();
  return withUser(user.id, async (db) => {
    const l = (await db.query(`select id, tender_id, department, title from "proj-dashboard-tender-links" where id = $1`, [linkId])).rows[0];
    if (!l) throw new NotFoundError();
    if (!canManageDepartment(user, l.department as Department)) throw new ForbiddenError("You do not have permission to delete links for this department.");
    const t = await loadRecord(db, l.tender_id);
    const d = await db.query(`delete from "proj-dashboard-tender-links" where id = $1`, [linkId]);
    if (d.rowCount === 0) throw new ForbiddenError();
    await logActivity(db, user, { action: "tender.link_delete", entityType: "tender", entityId: l.tender_id, summary: `Removed link "${l.title}" from ${t.code} – ${t.name}` });
  });
}

const MIME: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", dwg: "application/acad", dxf: "application/dxf",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", zip: "application/zip",
};
export const INLINE_EXT = new Set(["pdf", "png", "jpg", "jpeg"]);
const extOf = (name: string) => (name.split(".").pop() ?? "").toLowerCase();

export async function addFile(user: SessionUser, tenderId: string, dept: Department, file: { name: string; data: Buffer }) {
  const name = file.name.replace(/[\\/]/g, "_").trim().slice(0, 200);
  const ext = extOf(name);
  if (!name) throw new ValidationError("Choose a file to upload.");
  if (!(TENDER_FILE_EXTENSIONS as readonly string[]).includes(ext)) throw new ValidationError(`".${ext}" files are not allowed. Allowed: ${TENDER_FILE_EXTENSIONS.join(", ")}.`);
  if (file.data.length === 0) throw new ValidationError("The file is empty.");
  if (file.data.length > MAX_TENDER_FILE_BYTES) throw new ValidationError(`The file is larger than ${Math.round(MAX_TENDER_FILE_BYTES / 1024 / 1024)} MB.`);
  if (ext === "pdf" && !file.data.subarray(0, 1024).toString("latin1").includes("%PDF-")) throw new ValidationError(`"${name}" is not a valid PDF document.`);

  const key = `tender-files/${tenderId}/${crypto.randomUUID()}.${ext}`;
  let stored = false;
  try {
    return await withUser(user.id, async (db) => {
      const t = await loadRecord(db, tenderId);
      if (!canManageDepartment(user, dept)) throw new ForbiddenError("You do not have permission to upload files for this department.");
      await getStorage().put(key, file.data, MIME[ext] ?? "application/octet-stream");
      stored = true;
      const r = await db.query(
        `insert into "proj-dashboard-tender-files" (tender_id, department, file_name, content_type, file_size, storage_key, uploaded_by)
         values ($1,$2,$3,$4,$5,$6,$7) returning id`,
        [tenderId, dept, name, MIME[ext] ?? "application/octet-stream", file.data.length, key, user.id],
      );
      await logActivity(db, user, {
        action: "tender.file_upload", entityType: "tender", entityId: tenderId,
        summary: `Uploaded "${name}" to ${t.code} – ${t.name} (${dept === "design" ? "Design" : "Production"} Department)`,
      });
      return { id: r.rows[0].id as string };
    });
  } catch (e) {
    if (stored) await getStorage().delete(key).catch(() => undefined); // the DB write failed: do not leave an orphan file
    throw e;
  }
}

export async function deleteFile(user: SessionUser, fileId: string) {
  const removed = await withUser(user.id, async (db) => {
    const f = (await db.query(`select id, tender_id, department, file_name, storage_key from "proj-dashboard-tender-files" where id = $1`, [fileId])).rows[0];
    if (!f) throw new NotFoundError();
    if (!canManageDepartment(user, f.department as Department)) throw new ForbiddenError("You do not have permission to delete files for this department.");
    const t = await loadRecord(db, f.tender_id);
    const d = await db.query(`delete from "proj-dashboard-tender-files" where id = $1`, [fileId]);
    if (d.rowCount) await db.query(`insert into "proj-dashboard-storage-deletions" (storage_key) values ($1)`, [f.storage_key]);
    if (d.rowCount === 0) throw new ForbiddenError();
    await logActivity(db, user, {
      action: "tender.file_delete", entityType: "tender", entityId: f.tender_id,
      summary: `Deleted "${f.file_name}" from ${t.code} – ${t.name}`,
    });
    return f.storage_key as string;
  });
  await deleteStoredFiles([removed]).catch(() => undefined);
}

export async function getFileForDownload(user: SessionUser, fileId: string) {
  if (!UUID.test(fileId)) throw new NotFoundError();
  return withUser(user.id, async (db) => {
    const f = (await db.query(`select file_name, storage_key, tender_id from "proj-dashboard-tender-files" where id = $1`, [fileId])).rows[0];
    if (!f) throw new NotFoundError();
    const t = await loadRecord(db, f.tender_id);
    await logActivity(db, user, { action: "tender.file_download", entityType: "tender", entityId: f.tender_id, summary: `Downloaded "${f.file_name}" from ${t.code}` });
    const ext = extOf(f.file_name);
    return { key: f.storage_key as string, fileName: f.file_name as string, contentType: MIME[ext] ?? "application/octet-stream", inline: INLINE_EXT.has(ext) };
  });
}

// ---------------------------------------------------------------- workflow: approval stages + hand-off
async function notifyHolder(db: Db, user: SessionUser, to: Holder, t: { id: string; code: string; name: string }, title: string, body: string) {
  await notifyUsers(db, user, await permissionAudience(db, AUDIENCE_CODES[to]), {
    type: "tender.workflow", title, body: `${t.code} – ${t.name}${body ? `: ${body}` : ""}`, link: HOLDER_LINK[to],
  });
}

/** Set the status / remarks / tasks done of one action stage (1 = first meeting). */
export async function setStage(user: SessionUser, tenderId: string, dept: Department, stageNo: number, input: { status: string; remarks: string; tasks?: string[]; progress?: number }) {
  if (!canManageDepartment(user, dept)) throw new ForbiddenError("You do not have permission to update this department's approvals.");
  if (!(STAGE_STATUSES as readonly string[]).includes(input.status)) throw new ValidationError("Choose a valid status.");
  const status = input.status as StageStatus;
  const remarks = input.remarks.trim().slice(0, 1000);
  if ((input.tasks ?? []).some((x) => !(STAGE_TASKS as readonly string[]).includes(x))) throw new ValidationError("Choose valid tasks.");
  const tasks = STAGE_TASKS.filter((x) => (input.tasks ?? []).includes(x)); // canonical order, no duplicates
  if (input.progress !== undefined && !(STAGE_PROGRESS as readonly number[]).includes(input.progress)) throw new ValidationError("Choose a valid work progress.");
  return withUser(user.id, async (db) => {
    const t = await loadRecord(db, tenderId);
    if (!Number.isInteger(stageNo) || stageNo < 1 || stageNo > stageCount(t.meetings)) throw new ValidationError("That approval stage does not exist for this record.");
    const prev = (await db.query(`select status, remarks, tasks, progress from "proj-dashboard-tender-stages" where tender_id = $1 and department = $2 and stage_no = $3`, [tenderId, dept, stageNo])).rows[0];
    const progress = status === "submitted" ? 100 : (input.progress ?? prev?.progress ?? 0);
    const prevStatus = (prev?.status ?? "pending") as StageStatus;
    const prevTasks = ((prev?.tasks ?? []) as string[]).join(",");
    if (prevStatus === status && (prev?.remarks ?? "") === remarks && prevTasks === tasks.join(",") && (prev?.progress ?? 0) === progress) return { id: tenderId };
    await db.query(
      `insert into "proj-dashboard-tender-stages" (tender_id, department, stage_no, status, remarks, tasks, progress, updated_by) values ($1,$2,$3,$4,$5,$6,$8,$7)
       on conflict (tender_id, department, stage_no) do update set status = excluded.status, remarks = excluded.remarks, tasks = excluded.tasks, progress = excluded.progress, updated_by = excluded.updated_by, updated_at = now()`,
      [tenderId, dept, stageNo, status, remarks || null, tasks, user.id, progress],
    );
    const label = `${HOLDER_LABEL[dept]} ${stageHeading(dept, stageNo - 1)}`;
    await logActivity(db, user, {
      action: "tender.stage_update", entityType: "tender", entityId: tenderId,
      summary: `${label} of ${t.code} – ${t.name}: ${STAGE_STATUS_LABEL[status]}`,
      previous: { status: prevStatus, remarks: prev?.remarks ?? "", tasks: prevTasks }, next: { status, remarks, tasks: tasks.join(","), progress },
    });
    if (status !== prevStatus && status !== "pending") await notifyHolder(db, user, "marketing", t, `${label}: ${STAGE_STATUS_LABEL[status]}`, remarks);
    return { id: tenderId };
  });
}

/**
 * Pass a record on. Design / Production can only return it to Marketing, and only after the latest approval has been
 * worked on. Marketing can send it to Design or Production. The database function re-checks the permissions.
 */
export async function handoffRecord(user: SessionUser, tenderId: string, to: string) {
  if (!(["marketing", "design", "production"] as readonly string[]).includes(to)) throw new ValidationError("Choose a valid department.");
  const target = to as Holder;
  return withUser(user.id, async (db) => {
    const t = await loadRecord(db, tenderId);
    if (t.holder === target) throw new ConflictError(`This record is already with ${HOLDER_LABEL[target]}.`);
    if (target === "production" && t.status !== "won") throw new ConflictError("Only a Won tender can be sent to Production.");
    if (target === "production" && t.holder !== "design") throw new ForbiddenError("A record reaches Production through the Design Department.");
    if (!hasPerm(user, PERMS.tenderManage)) {
      // Design may return a record to Marketing or (when Won) pass it to Production; Production may only return it.
      if (target === "design") throw new ForbiddenError("Only Marketing can send a record to Design.");
      if (target === "production" && t.holder !== "design") throw new ForbiddenError("Only Design can send a record to Production.");
      if (t.holder === "marketing" || !canManageDepartment(user, t.holder)) throw new ForbiddenError("You do not have permission to move this record.");
      const n = stageCount(t.meetings);
      const latest = (await db.query(
        `select status, tasks from "proj-dashboard-tender-stages" where tender_id = $1 and department = $2 and stage_no = $3`, [tenderId, t.holder, n],
      )).rows[0];
      if (!latest || latest.status !== "submitted" || !(latest.tasks as string[]).length)
        throw new ConflictError(`Set the ${stageHeading(t.holder, n - 1)} to Submitted and tick the completed tasks before passing the record on.`);
    }
    await db.query(`select app_tender_handoff($1, $2)`, [tenderId, target]);
    await logActivity(db, user, {
      action: "tender.handoff", entityType: "tender", entityId: tenderId,
      summary: `${t.code} – ${t.name} moved from ${HOLDER_LABEL[t.holder]} to ${HOLDER_LABEL[target]}`, previous: { department: t.holder }, next: { department: target },
    });
    await notifyHolder(db, user, target, t, target === "marketing" ? `Returned by ${HOLDER_LABEL[t.holder]}` : "New record for your department", `from ${HOLDER_LABEL[t.holder]}`);
    return { id: tenderId };
  });
}

// ---------------------------------------------------------------- overviews
export type StatusCount = { status: TenderStatus; n: number };
export type Overview = {
  total: number; byStatus: StatusCount[]; totalCost: number; links: number;
  /** expected project cost summed per status (same order as byStatus) */
  valueByStatus: number[];
  /** department overviews: records held by this department (pending action) / by any other department (completed here) */
  pending: number; completed: number;
  pendingList: { id: string; code: string; name: string; actionNeeded: string | null; updatedAt: string }[];
  recent: { id: string; code: string; name: string; status: TenderStatus; workType: TenderWorkType; workTypeOther: string | null; updatedAt: string }[];
};

/** dept = undefined -> every record (Marketing & Tender overview). */
export async function getRecordOverview(user: SessionUser, dept?: Department): Promise<Overview> {
  if (dept) assertView(user, dept);
  else if (!hasPerm(user, PERMS.tenderView) && !hasPerm(user, PERMS.tenderManage)) throw new ForbiddenError();
  const params: unknown[] = [];
  const w = dept ? `where ${SCOPE[dept]}` : "";
  return withUser(user.id, async (db) => {
    const s = (await db.query(`select t.status, count(*)::int as n, coalesce(sum(t.expected_cost),0)::float8 as cost from "proj-dashboard-tenders" t ${w} group by t.status`, params)).rows;
    const links = (await db.query(
      `select count(*)::int as n from "proj-dashboard-tender-links" f join "proj-dashboard-tenders" t on t.id = f.tender_id ${w}`, params,
    )).rows[0].n as number;
    const split = dept
      ? (await db.query(`select count(*) filter (where t.current_department = $1)::int as pending, count(*) filter (where t.current_department <> $1)::int as completed from "proj-dashboard-tenders" t ${w}`, [dept])).rows[0]
      : { pending: 0, completed: 0 };
    const pendingList = dept
      ? (await db.query(`select t.id, t.code, t.name, t.action_needed, t.updated_at from "proj-dashboard-tenders" t ${w ? `${w} and` : "where"} t.current_department = $1 order by t.updated_at desc limit 6`, [dept])).rows
      : [];
    const recent = (await db.query(
      `select t.id, t.code, t.name, t.status, t.work_type, t.work_type_other, t.updated_at from "proj-dashboard-tenders" t ${w} order by t.updated_at desc limit 6`, params,
    )).rows;
    return {
      total: s.reduce((a, x) => a + (x.n as number), 0),
      byStatus: TENDER_STATUSES.map((st) => ({ status: st, n: (s.find((x) => x.status === st)?.n as number | undefined) ?? 0 })),
      valueByStatus: TENDER_STATUSES.map((st) => Number(s.find((x) => x.status === st)?.cost ?? 0)),
      totalCost: s.reduce((a, x) => a + Number(x.cost), 0), links,
      pending: split.pending as number, completed: split.completed as number,
      pendingList: pendingList.map((x) => ({ id: x.id, code: x.code, name: x.name, actionNeeded: x.action_needed, updatedAt: x.updated_at })),
      recent: recent.map((x) => ({ id: x.id, code: x.code, name: x.name, status: x.status, workType: x.work_type, workTypeOther: x.work_type_other, updatedAt: x.updated_at })),
    };
  });
}
