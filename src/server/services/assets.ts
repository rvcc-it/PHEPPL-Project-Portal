import "server-only";
import { withUser, type Db } from "@/lib/db";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";
import { ASSET_CATEGORIES, ASSET_STATUSES, type AssetCategory, type AssetStatus } from "@/lib/hr-constants";
import { assetSchema } from "@/lib/hr-schema";
import { assertPerm, type SessionUser } from "@/server/session-user";
import { diff, logActivity } from "@/server/activity";

export type Asset = {
  id: string; assetNo: string; category: AssetCategory; categoryOther: string | null; name: string; identifier: string | null;
  assignedTo: string | null; assignedToName: string | null; assignedToEmpNo: string | null; assignedDate: string | null;
  status: AssetStatus; remarks: string | null; updatedAt: string;
};

const SORTS: Record<string, string> = {
  assetno: "a.asset_no", category: "a.category", name: "a.name", identifier: "a.identifier", assigned: "s.full_name", date: "a.assigned_date",
  status: "a.status", updated: "a.updated_at",
};
const SELECT = `select a.*, s.full_name as assigned_name, s.emp_no as assigned_emp_no from "proj-dashboard-assets" a left join "proj-dashboard-staff" s on s.id = a.assigned_to`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parse(raw: unknown) {
  const r = assetSchema.safeParse(raw);
  if (!r.success) {
    const fe: Record<string, string> = {};
    r.error.issues.forEach((i) => (fe[String(i.path[0])] ??= i.message));
    throw new ValidationError("Please correct the highlighted fields.", fe);
  }
  const v = r.data;
  return { ...v, categoryOther: v.category === "other" ? v.categoryOther : "" };
}
const nul = (s: string) => (s ? s : null);

function map(x: Record<string, unknown>): Asset {
  return {
    id: x.id as string, assetNo: x.asset_no as string, category: x.category as AssetCategory, categoryOther: x.category_other as string | null,
    name: x.name as string, identifier: x.identifier as string | null, assignedTo: x.assigned_to as string | null,
    assignedToName: x.assigned_name as string | null, assignedToEmpNo: x.assigned_emp_no as string | null, assignedDate: x.assigned_date as string | null,
    status: x.status as AssetStatus, remarks: x.remarks as string | null, updatedAt: x.updated_at as string,
  };
}
// audit: show the employee by name (not just an id) and keep the same field spelling as the form
const comparable = (a: Asset) => ({
  category: a.category, categoryOther: a.categoryOther ?? "", name: a.name, identifier: a.identifier ?? "",
  assignedTo: a.assignedToName ? `${a.assignedToName} (${a.assignedToEmpNo})` : "", assignedDate: a.assignedDate ?? "", status: a.status, remarks: a.remarks ?? "",
});

function assertView(user: SessionUser) {
  if (!hasPerm(user, PERMS.hrView) && !hasPerm(user, PERMS.hrManage)) throw new ForbiddenError();
}

async function staffLabel(db: Db, id: string) {
  const r = (await db.query(`select full_name, emp_no, status from "proj-dashboard-staff" where id = $1`, [id])).rows[0];
  if (!r) throw new ValidationError("The selected employee does not exist.", { assignedTo: "The selected employee does not exist." });
  return r as { full_name: string; emp_no: string; status: string };
}

export async function listAssets(user: SessionUser, opts: { q?: string; status?: string; category?: string; page: number; pageSize: number; sort: string; dir: "asc" | "desc" }) {
  assertView(user);
  const where: string[] = [];
  const params: unknown[] = [];
  const q = opts.q?.trim();
  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    const p = `$${params.length}`;
    where.push(`(a.asset_no ilike ${p} or a.name ilike ${p} or a.identifier ilike ${p} or s.full_name ilike ${p} or a.category_other ilike ${p})`);
  }
  if (opts.status && (ASSET_STATUSES as readonly string[]).includes(opts.status)) {
    params.push(opts.status);
    where.push(`a.status = $${params.length}`);
  }
  if (opts.category && (ASSET_CATEGORIES as readonly string[]).includes(opts.category)) {
    params.push(opts.category);
    where.push(`a.category = $${params.length}`);
  }
  const w = where.length ? `where ${where.join(" and ")}` : "";
  const order = `${SORTS[opts.sort] ?? SORTS.updated} ${opts.dir === "asc" ? "asc" : "desc"} nulls last, a.asset_no desc`;
  return withUser(user.id, async (db) => {
    const total = (await db.query(`select count(*)::int as n from "proj-dashboard-assets" a left join "proj-dashboard-staff" s on s.id = a.assigned_to ${w}`, params)).rows[0].n as number;
    const rows = (await db.query(`${SELECT} ${w} order by ${order} limit ${opts.pageSize} offset ${(opts.page - 1) * opts.pageSize}`, params)).rows;
    return { items: rows.map(map), total, page: opts.page, pageSize: opts.pageSize };
  });
}

export async function getAsset(user: SessionUser, id: string): Promise<Asset> {
  assertView(user);
  if (!UUID.test(id)) throw new NotFoundError();
  return withUser(user.id, async (db) => {
    const r = (await db.query(`${SELECT} where a.id = $1`, [id])).rows[0];
    if (!r) throw new NotFoundError();
    return map(r);
  });
}

async function nextAssetNo(db: Db) {
  await db.query(`select pg_advisory_xact_lock(hashtext('proj-dashboard-asset-no'))`);
  const r = await db.query(`select coalesce(max(substring(asset_no from '[0-9]+$')::int), 0) + 1 as n from "proj-dashboard-assets"`);
  return `AST-${String(r.rows[0].n).padStart(3, "0")}`;
}

export async function createAsset(user: SessionUser, raw: unknown) {
  assertPerm(user, PERMS.hrManage);
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const who = i.assignedTo ? await staffLabel(db, i.assignedTo) : null;
    const assetNo = await nextAssetNo(db);
    const r = await db.query(
      `insert into "proj-dashboard-assets" (asset_no, category, category_other, name, identifier, assigned_to, assigned_date, status, remarks, created_by, updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10) returning id`,
      [assetNo, i.category, nul(i.categoryOther), i.name, nul(i.identifier), nul(i.assignedTo), nul(i.assignedDate), i.status, nul(i.remarks), user.id],
    );
    await logActivity(db, user, {
      action: "asset.create", entityType: "asset", entityId: r.rows[0].id,
      summary: `Added asset ${assetNo} – ${i.name}${who ? ` (assigned to ${who.full_name})` : ""}`,
      next: { ...i, assignedTo: who ? `${who.full_name} (${who.emp_no})` : "" },
    });
    return { id: r.rows[0].id as string, assetNo };
  });
}

export async function updateAsset(user: SessionUser, id: string, raw: unknown) {
  assertPerm(user, PERMS.hrManage);
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const row = (await db.query(`${SELECT} where a.id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    const who = i.assignedTo ? await staffLabel(db, i.assignedTo) : null;
    if (who?.status === "resigned" && i.assignedTo !== cur.assignedTo)
      throw new ValidationError("A resigned employee cannot be given new assets.", { assignedTo: "A resigned employee cannot be given new assets." });
    const u = await db.query(
      `update "proj-dashboard-assets" set category=$2, category_other=$3, name=$4, identifier=$5, assigned_to=$6, assigned_date=$7, status=$8, remarks=$9, updated_by=$10 where id=$1`,
      [id, i.category, nul(i.categoryOther), i.name, nul(i.identifier), nul(i.assignedTo), nul(i.assignedDate), i.status, nul(i.remarks), user.id],
    );
    if (u.rowCount === 0) throw new ForbiddenError();
    const d = diff(comparable(cur), { ...i, assignedTo: who ? `${who.full_name} (${who.emp_no})` : "" });
    const reassigned = d.changed.includes("assignedTo");
    if (d.changed.length)
      await logActivity(db, user, {
        action: reassigned ? "asset.assign" : "asset.update", entityType: "asset", entityId: id,
        summary: `${reassigned ? "Reassigned" : "Updated"} asset ${cur.assetNo} – ${i.name} (${d.changed.join(", ")})`, previous: d.previous, next: d.next,
      });
    return { id };
  });
}

export async function deleteAsset(user: SessionUser, id: string) {
  assertPerm(user, PERMS.hrManage);
  return withUser(user.id, async (db) => {
    const row = (await db.query(`${SELECT} where a.id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    const d = await db.query(`delete from "proj-dashboard-assets" where id = $1`, [id]);
    if (d.rowCount === 0) throw new ForbiddenError();
    await logActivity(db, user, { action: "asset.delete", entityType: "asset", entityId: id, summary: `Deleted asset ${cur.assetNo} – ${cur.name}`, previous: comparable(cur) });
  });
}
