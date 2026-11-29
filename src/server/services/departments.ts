import "server-only";
import crypto from "node:crypto";
import { withUser, type Db } from "@/lib/db";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";
import {
  DESIGN_WORK_TYPES, PRODUCTION_WORK_TYPES, MAX_TENDER_FILE_BYTES, TENDER_FILE_EXTENSIONS, TENDER_STATUSES, departmentOf,
  type Department, type TenderStatus, type TenderWorkType,
} from "@/lib/tender-constants";
import { getStorage } from "@/server/storage";
import { logActivity } from "@/server/activity";
import { deleteStoredFiles } from "@/server/cleanup";
import type { SessionUser } from "@/server/session-user";

const VIEW = { design: PERMS.designView, production: PERMS.productionView } as const;
const MANAGE = { design: PERMS.designManage, production: PERMS.productionManage } as const;
const TYPES: Record<Department, readonly TenderWorkType[]> = { design: DESIGN_WORK_TYPES, production: PRODUCTION_WORK_TYPES };

export const canViewDepartment = (u: SessionUser, d: Department) => hasPerm(u, VIEW[d]) || hasPerm(u, MANAGE[d]);
export const canManageDepartment = (u: SessionUser, d: Department) => hasPerm(u, MANAGE[d]);
function assertView(u: SessionUser, d: Department) {
  if (!canViewDepartment(u, d)) throw new ForbiddenError();
}

export type DeptRecord = {
  id: string; code: string; name: string; sourcePerson: string | null; workType: TenderWorkType; workTypeOther: string | null;
  startDate: string | null; finalisedDate: string | null; status: TenderStatus; fileCount: number;
};
export type DeptFile = { id: string; fileName: string; size: number; uploadedAt: string; uploadedBy: string | null };

const SORTS: Record<string, string> = {
  code: "t.code", name: "t.name", source: "t.source_person", type: "t.work_type", start: "t.start_date", finalised: "t.finalised_date",
  status: "t.status", files: "file_count", updated: "t.updated_at",
};

export async function listDepartment(
  user: SessionUser, dept: Department,
  opts: { q?: string; status?: string; page: number; pageSize: number; sort: string; dir: "asc" | "desc" },
) {
  assertView(user, dept);
  const params: unknown[] = [TYPES[dept]];
  const where = ["t.work_type = any($1::text[])"];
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
              (select count(*)::int from "proj-dashboard-tender-files" f where f.tender_id = t.id) as file_count,
              count(*) over()::int as total
         from "proj-dashboard-tenders" t where ${where.join(" and ")}
        order by ${order} limit ${opts.pageSize} offset ${(opts.page - 1) * opts.pageSize}`,
      params,
    );
    const items: DeptRecord[] = r.rows.map((x) => ({
      id: x.id, code: x.code, name: x.name, sourcePerson: x.source_person, workType: x.work_type, workTypeOther: x.work_type_other,
      startDate: x.start_date, finalisedDate: x.finalised_date, status: x.status, fileCount: x.file_count,
    }));
    return { items, total: r.rows[0]?.total ?? 0, page: opts.page, pageSize: opts.pageSize };
  });
}

/** Loads a record and the department that owns it; RLS makes this a 404 for anyone without access. */
async function loadRecord(db: Db, tenderId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenderId)) throw new NotFoundError();
  const r = (await db.query(`select id, code, name, work_type from "proj-dashboard-tenders" where id = $1`, [tenderId])).rows[0];
  if (!r) throw new NotFoundError();
  return { id: r.id as string, code: r.code as string, name: r.name as string, dept: departmentOf(r.work_type as TenderWorkType) };
}

export async function listFiles(user: SessionUser, tenderId: string): Promise<{ code: string; name: string; department: Department; canManage: boolean; files: DeptFile[] }> {
  return withUser(user.id, async (db) => {
    const t = await loadRecord(db, tenderId);
    const rows = (await db.query(
      `select f.id, f.file_name, f.file_size, f.created_at, u.full_name as uploader
         from "proj-dashboard-tender-files" f left join "proj-dashboard-users" u on u.id = f.uploaded_by
        where f.tender_id = $1 order by f.created_at desc`,
      [tenderId],
    )).rows;
    return {
      code: t.code, name: t.name, department: t.dept, canManage: canManageDepartment(user, t.dept),
      files: rows.map((x) => ({ id: x.id, fileName: x.file_name, size: Number(x.file_size), uploadedAt: x.created_at, uploadedBy: x.uploader })),
    };
  });
}

const MIME: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", dwg: "application/acad", dxf: "application/dxf",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", zip: "application/zip",
};
export const INLINE_EXT = new Set(["pdf", "png", "jpg", "jpeg"]);
const extOf = (name: string) => (name.split(".").pop() ?? "").toLowerCase();

export async function addFile(user: SessionUser, tenderId: string, file: { name: string; data: Buffer }) {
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
      if (!canManageDepartment(user, t.dept)) throw new ForbiddenError("You do not have permission to upload files for this department.");
      await getStorage().put(key, file.data, MIME[ext] ?? "application/octet-stream");
      stored = true;
      const r = await db.query(
        `insert into "proj-dashboard-tender-files" (tender_id, department, file_name, content_type, file_size, storage_key, uploaded_by)
         values ($1,$2,$3,$4,$5,$6,$7) returning id`,
        [tenderId, t.dept, name, MIME[ext] ?? "application/octet-stream", file.data.length, key, user.id],
      );
      await logActivity(db, user, {
        action: "tender.file_upload", entityType: "tender", entityId: tenderId,
        summary: `Uploaded "${name}" to ${t.code} – ${t.name} (${t.dept === "design" ? "Design" : "Production"} Department)`,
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
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(fileId)) throw new NotFoundError();
  return withUser(user.id, async (db) => {
    const f = (await db.query(`select file_name, storage_key, tender_id from "proj-dashboard-tender-files" where id = $1`, [fileId])).rows[0];
    if (!f) throw new NotFoundError();
    const t = await loadRecord(db, f.tender_id);
    await logActivity(db, user, { action: "tender.file_download", entityType: "tender", entityId: f.tender_id, summary: `Downloaded "${f.file_name}" from ${t.code}` });
    const ext = extOf(f.file_name);
    return { key: f.storage_key as string, fileName: f.file_name as string, contentType: MIME[ext] ?? "application/octet-stream", inline: INLINE_EXT.has(ext) };
  });
}

// ---------------------------------------------------------------- overviews
export type StatusCount = { status: TenderStatus; n: number };
export type Overview = {
  total: number; byStatus: StatusCount[]; totalCost: number; files: number;
  /** expected project cost summed per status (same order as byStatus) */
  valueByStatus: number[];
  recent: { id: string; code: string; name: string; status: TenderStatus; workType: TenderWorkType; workTypeOther: string | null; updatedAt: string }[];
};

/** dept = undefined -> every record (Marketing & Tender overview). */
export async function getRecordOverview(user: SessionUser, dept?: Department): Promise<Overview> {
  if (dept) assertView(user, dept);
  else if (!hasPerm(user, PERMS.tenderView) && !hasPerm(user, PERMS.tenderManage)) throw new ForbiddenError();
  const params: unknown[] = dept ? [TYPES[dept]] : [];
  const w = dept ? "where t.work_type = any($1::text[])" : "";
  return withUser(user.id, async (db) => {
    const s = (await db.query(`select t.status, count(*)::int as n, coalesce(sum(t.expected_cost),0)::float8 as cost from "proj-dashboard-tenders" t ${w} group by t.status`, params)).rows;
    const files = (await db.query(
      `select count(*)::int as n from "proj-dashboard-tender-files" f join "proj-dashboard-tenders" t on t.id = f.tender_id ${w}`, params,
    )).rows[0].n as number;
    const recent = (await db.query(
      `select t.id, t.code, t.name, t.status, t.work_type, t.work_type_other, t.updated_at from "proj-dashboard-tenders" t ${w} order by t.updated_at desc limit 6`, params,
    )).rows;
    return {
      total: s.reduce((a, x) => a + (x.n as number), 0),
      byStatus: TENDER_STATUSES.map((st) => ({ status: st, n: (s.find((x) => x.status === st)?.n as number | undefined) ?? 0 })),
      valueByStatus: TENDER_STATUSES.map((st) => Number(s.find((x) => x.status === st)?.cost ?? 0)),
      totalCost: s.reduce((a, x) => a + Number(x.cost), 0), files,
      recent: recent.map((x) => ({ id: x.id, code: x.code, name: x.name, status: x.status, workType: x.work_type, workTypeOther: x.work_type_other, updatedAt: x.updated_at })),
    };
  });
}
