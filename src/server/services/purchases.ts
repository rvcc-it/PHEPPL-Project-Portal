import "server-only";
import { withUser, type Db } from "@/lib/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";
import { asKind, KIND_TEXT, MAX_PURCHASES_PER_PROJECT, PURCHASE_STATUSES, PURCHASE_STATUS_LABEL, purchaseHeading, type PurchaseKind, type PurchaseStatus } from "@/lib/purchases-constants";
import { purchaseSchema } from "@/lib/purchases-schema";
import { assertPerm, type SessionUser } from "@/server/session-user";
import { diff, logActivity } from "@/server/activity";

export type Purchase = {
  kind: PurchaseKind; id: string; projectId: string; no: number; date: string | null; supplier: string | null; description: string; amount: string; additionalCost: string; total: string;
  status: PurchaseStatus; remarks: string | null; updatedAt: string;
};
export type PurchaseProject = {
  id: string; code: string; name: string; client: string; location: string; tenderCode: string; purchases: Purchase[]; total: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SORTS: Record<string, string> = { code: "pr.project_code", name: "pr.project_name", client: "pr.client", total: "total", count: "n", updated: "last_update" };

const canViewPurchases = (u: SessionUser) => hasPerm(u, PERMS.purchasesView) || hasPerm(u, PERMS.purchasesManage);
function assertView(user: SessionUser) {
  if (!canViewPurchases(user)) throw new ForbiddenError();
}
function parse(raw: unknown) {
  const r = purchaseSchema.safeParse(raw);
  if (!r.success) {
    const fe: Record<string, string> = {};
    r.error.issues.forEach((i) => (fe[String(i.path[0])] ??= i.message));
    throw new ValidationError("Please correct the highlighted fields.", fe);
  }
  return r.data;
}
const nul = (s: string) => (s ? s : null);
const map = (x: Record<string, unknown>): Purchase => ({
  kind: asKind(x.kind), id: x.id as string, projectId: x.project_id as string, no: x.purchase_no as number, date: (x.purchase_date as string | null) ?? null,
  supplier: (x.supplier as string | null) ?? null, description: x.description as string, amount: String(x.amount), additionalCost: String(x.additional_cost ?? 0), total: String(x.total_cost ?? x.amount), status: x.status as PurchaseStatus,
  remarks: (x.remarks as string | null) ?? null, updatedAt: x.updated_at as string,
});
const comparable = (p: { date: string | null; supplier: string | null; description: string; amount: string; additionalCost: string; status: string; remarks: string | null }) => ({
  date: p.date ?? "", supplier: p.supplier ?? "", description: p.description, amount: String(Number(p.amount)), additionalCost: String(Number(p.additionalCost || 0)), status: p.status, remarks: p.remarks ?? "",
});

/** Won projects (created from a Won marketing record) with their purchases. */
export async function listPurchaseProjects(user: SessionUser, opts: { q?: string; page: number; pageSize: number; sort: string; dir: "asc" | "desc" }, kindIn: PurchaseKind = "purchase") {
  assertView(user);
  const kind = asKind(kindIn);
  const params: unknown[] = [];
  const where: string[] = [];
  const q = opts.q?.trim();
  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    where.push(`(pr.project_code ilike $1 or pr.project_name ilike $1 or pr.client ilike $1 or pr.tender_code ilike $1)`);
  }
  const w = where.length ? `where ${where.join(" and ")}` : "";
  const order = `${SORTS[opts.sort] ?? SORTS.updated} ${opts.dir === "asc" ? "asc" : "desc"} nulls last, pr.project_code`;
  return withUser(user.id, async (db) => {
    const r = await db.query(
      `select pr.*, count(*) over()::int as total_rows, count(pu.id)::int as n, coalesce(sum(pu.total_cost), 0) as total, max(pu.updated_at) as last_update
         from app_purchase_projects() pr left join "proj-dashboard-purchases" pu on pu.project_id = pr.project_id and pu.kind = '${kind}'
         ${w} group by pr.project_id, pr.project_code, pr.project_name, pr.client, pr.project_location, pr.project_status, pr.tender_code
        order by ${order} limit ${opts.pageSize} offset ${(opts.page - 1) * opts.pageSize}`,
      params,
    );
    const ids = r.rows.map((x) => x.project_id as string);
    const rows = ids.length
      ? (await db.query(`select * from "proj-dashboard-purchases" where project_id = any($1::uuid[]) and kind = '${kind}' order by project_id, purchase_no`, [ids])).rows.map(map)
      : [];
    const items: PurchaseProject[] = r.rows.map((x) => ({
      id: x.project_id, code: x.project_code, name: x.project_name, client: x.client, location: x.project_location, tenderCode: x.tender_code,
      purchases: rows.filter((p) => p.projectId === x.project_id), total: Number(x.total),
    }));
    return { items, total: r.rows[0]?.total_rows ?? 0, page: opts.page, pageSize: opts.pageSize };
  });
}

/** Every purchase of one project (used by the purchases dialog and the project page). Needs purchases access or contract-value access. */
export async function listProjectPurchases(user: SessionUser, projectId: string, kindIn: PurchaseKind = "purchase") {
  const kind = asKind(kindIn);
  if (!canViewCosts(user) && !hasPerm(user, PERMS.projectViewContractValue)) throw new ForbiddenError();
  if (!UUID.test(projectId)) throw new NotFoundError();
  return withUser(user.id, async (db) => {
    const won = (await db.query(`select app_is_won_project($1) as won`, [projectId])).rows[0].won as boolean;
    const p = (await db.query(`select code, name from "proj-dashboard-projects" where id = $1`, [projectId])).rows[0]
      ?? (canViewCosts(user) ? (await db.query(`select project_code as code, project_name as name from app_purchase_projects() where project_id = $1`, [projectId])).rows[0] : undefined);
    if (!p) throw new NotFoundError();
    const rows = (await db.query(`select * from "proj-dashboard-purchases" where project_id = $1 and kind = '${kind}' order by purchase_no`, [projectId])).rows.map(map);
    return {
      code: p.code as string, name: p.name as string, won, canManage: hasPerm(user, PERMS.purchasesManage) && won, canMarkPaid: hasPerm(user, PERMS.accountsManage), purchases: rows,
      total: rows.reduce((t, x) => t + Number(x.total), 0),
    };
  });
}

async function loadWonProject(db: Db, projectId: string) {
  if (!UUID.test(projectId)) throw new NotFoundError();
  const p = (await db.query(`select project_id as id, project_code as code, project_name as name from app_purchase_projects() where project_id = $1`, [projectId])).rows[0];
  if (!p) throw new ConflictError("Purchases and sub contracts can only be recorded on Won projects.");
  return p as { id: string; code: string; name: string };
}

export async function createPurchase(user: SessionUser, projectId: string, raw: unknown, kindIn: PurchaseKind = "purchase") {
  assertPerm(user, PERMS.purchasesManage);
  const kind = asKind(kindIn);
  const T = KIND_TEXT[kind];
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const p = await loadWonProject(db, projectId);
    await db.query(`select pg_advisory_xact_lock(hashtext($1))`, [`proj-dashboard-purchase-${projectId}-${kind}`]);
    const n = (await db.query(`select coalesce(max(purchase_no), 0)::int as m, count(*)::int as c from "proj-dashboard-purchases" where project_id = $1 and kind = $2`, [projectId, kind])).rows[0];
    if (n.c >= MAX_PURCHASES_PER_PROJECT) throw new ValidationError(`A project can have at most ${MAX_PURCHASES_PER_PROJECT} ${T.many.toLowerCase()}.`);
    const no = n.m + 1;
    const r = await db.query(
      `insert into "proj-dashboard-purchases" (project_id, purchase_no, purchase_date, supplier, description, amount, status, remarks, created_by, updated_by, additional_cost, kind)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$11) returning id`,
      [projectId, no, nul(i.purchaseDate), nul(i.supplier), i.description, i.amount, i.status, nul(i.remarks), user.id, i.additionalCost || "0", kind],
    );
    await logActivity(db, user, {
      action: "purchase.create", entityType: "purchase", entityId: r.rows[0].id, projectId,
      summary: `${purchaseHeading(no, kind)} added to ${p.code} – ${p.name}: ${i.description} (${Number(i.amount) + Number(i.additionalCost || 0)})`, next: i,
    });
    return { id: r.rows[0].id as string, no };
  });
}

export async function updatePurchase(user: SessionUser, id: string, raw: unknown) {
  assertPerm(user, PERMS.purchasesManage);
  if (!UUID.test(id)) throw new NotFoundError();
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const row = (await db.query(`select * from "proj-dashboard-purchases" where id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    const u = await db.query(
      `update "proj-dashboard-purchases" set purchase_date=$2, supplier=$3, description=$4, amount=$5, status=$6, remarks=$7, updated_by=$8, additional_cost=$9 where id=$1`,
      [id, nul(i.purchaseDate), nul(i.supplier), i.description, i.amount, i.status, nul(i.remarks), user.id, i.additionalCost || "0"],
    );
    if (u.rowCount === 0) throw new ForbiddenError();
    const d = diff(comparable(cur), comparable({ date: nul(i.purchaseDate), supplier: nul(i.supplier), description: i.description, amount: i.amount, additionalCost: i.additionalCost || "0", status: i.status, remarks: nul(i.remarks) }));
    if (d.changed.length)
      await logActivity(db, user, {
        action: "purchase.update", entityType: "purchase", entityId: id, projectId: cur.projectId,
        summary: `${purchaseHeading(cur.no, cur.kind)} updated (${d.changed.join(", ")}) – status ${PURCHASE_STATUS_LABEL[i.status]}`, previous: d.previous, next: d.next,
      });
    return { id, projectId: cur.projectId };
  });
}

/** Accounts: switch a purchase / sub contract between Paid and Unpaid (Unpaid = Delivered). Nothing else can be changed from Accounts. */
export async function setPurchasePaid(user: SessionUser, id: string, paid: boolean) {
  assertPerm(user, PERMS.accountsManage);
  if (!UUID.test(id)) throw new NotFoundError();
  return withUser(user.id, async (db) => {
    const row = (await db.query(`select * from "proj-dashboard-purchases" where id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    if ((cur.status === "paid") === paid) return { id, projectId: cur.projectId };
    await db.query(`select app_set_purchase_paid($1, $2)`, [id, paid]);
    const next: PurchaseStatus = paid ? "paid" : "delivered";
    await logActivity(db, user, {
      action: "purchase.payment", entityType: "purchase", entityId: id, projectId: cur.projectId,
      summary: `${purchaseHeading(cur.no, cur.kind)} marked ${paid ? "Paid" : "Unpaid"} (${cur.description})`, previous: { status: cur.status }, next: { status: next },
    });
    return { id, projectId: cur.projectId };
  });
}

export async function deletePurchase(user: SessionUser, id: string) {
  assertPerm(user, PERMS.purchasesManage);
  if (!UUID.test(id)) throw new NotFoundError();
  return withUser(user.id, async (db) => {
    const row = (await db.query(`select * from "proj-dashboard-purchases" where id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    const d = await db.query(`delete from "proj-dashboard-purchases" where id = $1`, [id]);
    if (d.rowCount === 0) throw new ForbiddenError();
    // keep the numbering 1st, 2nd, 3rd ... without gaps
    await db.query(
      `update "proj-dashboard-purchases" p set purchase_no = r.rn from (select id, row_number() over (order by purchase_no)::int as rn from "proj-dashboard-purchases" where project_id = $1 and kind = $2) r
        where p.id = r.id and p.purchase_no <> r.rn`,
      [cur.projectId, cur.kind],
    );
    await logActivity(db, user, {
      action: "purchase.delete", entityType: "purchase", entityId: id, projectId: cur.projectId,
      summary: `${purchaseHeading(cur.no, cur.kind)} deleted: ${cur.description} (${Number(cur.total)})`, previous: comparable(cur),
    });
  });
}


// ---------------------------------------------------------------- Accounts: purchase expenses, project by project
// Purchases that are Ordered, Delivered or Paid count as expenses; Planned ones are only shown separately.
const EXPENSE_SORTS: Record<string, string> = { code: "pr.project_code", name: "pr.project_name", client: "pr.client", spend: "spend", paid: "paid", due: "(coalesce(sum(pu.total_cost) filter (where pu.status <> 'planned'), 0) - coalesce(sum(pu.total_cost) filter (where pu.status = 'paid'), 0))" };
const canViewCosts = (u: SessionUser) => canViewPurchases(u) || hasPerm(u, PERMS.accountsView) || hasPerm(u, PERMS.accountsManage);

export type PurchaseExpenseProject = { id: string; code: string; name: string; client: string; count: number; purchases: number; subContracts: number; spend: number; paid: number; due: number; planned: number };

export async function listPurchaseExpenses(user: SessionUser, opts: { q?: string; page: number; pageSize: number; sort: string; dir: "asc" | "desc" }) {
  if (!hasPerm(user, PERMS.accountsView) && !hasPerm(user, PERMS.accountsManage)) throw new ForbiddenError();
  const params: unknown[] = [];
  const where: string[] = [];
  const q = opts.q?.trim();
  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    where.push(`(pr.project_code ilike $1 or pr.project_name ilike $1 or pr.client ilike $1)`);
  }
  const w = where.length ? `where ${where.join(" and ")}` : "";
  const order = `${EXPENSE_SORTS[opts.sort] ?? EXPENSE_SORTS.spend} ${opts.dir === "asc" ? "asc" : "desc"} nulls last, pr.project_code`;
  return withUser(user.id, async (db) => {
    const r = await db.query(
      `select pr.project_id, pr.project_code, pr.project_name, pr.client, count(*) over()::int as total_rows,
              count(pu.id) filter (where pu.status <> 'planned')::int as n,
              coalesce(sum(pu.total_cost) filter (where pu.status <> 'planned' and pu.kind = 'purchase'), 0) as purchases,
              coalesce(sum(pu.total_cost) filter (where pu.status <> 'planned' and pu.kind = 'subcontract'), 0) as subs,
              coalesce(sum(pu.total_cost) filter (where pu.status <> 'planned'), 0) as spend,
              coalesce(sum(pu.total_cost) filter (where pu.status = 'paid'), 0) as paid,
              coalesce(sum(pu.total_cost) filter (where pu.status = 'planned'), 0) as planned
         from app_purchase_projects() pr join "proj-dashboard-purchases" pu on pu.project_id = pr.project_id
         ${w} group by pr.project_id, pr.project_code, pr.project_name, pr.client
        order by ${order} limit ${opts.pageSize} offset ${(opts.page - 1) * opts.pageSize}`,
      params,
    );
    const t = (await db.query(
      `select coalesce(sum(pu.total_cost) filter (where pu.status <> 'planned'), 0) as spend, coalesce(sum(pu.total_cost) filter (where pu.status = 'paid'), 0) as paid
         from app_purchase_projects() pr join "proj-dashboard-purchases" pu on pu.project_id = pr.project_id ${w}`,
      params,
    )).rows[0];
    const items: PurchaseExpenseProject[] = r.rows.map((x) => ({
      id: x.project_id, code: x.project_code, name: x.project_name, client: x.client, count: x.n, purchases: Number(x.purchases), subContracts: Number(x.subs), spend: Number(x.spend), paid: Number(x.paid),
      due: Number(x.spend) - Number(x.paid), planned: Number(x.planned),
    }));
    return { items, total: r.rows[0]?.total_rows ?? 0, page: opts.page, pageSize: opts.pageSize, spend: Number(t.spend), paid: Number(t.paid) };
  });
}

export async function getPurchasesOverview(user: SessionUser) {
  assertView(user);
  return withUser(user.id, async (db) => {
    const proj = (await db.query(`select count(*)::int as n from app_purchase_projects()`)).rows[0].n as number;
    const t = (await db.query(`select count(*)::int as n, coalesce(sum(total_cost), 0) as total, count(distinct project_id)::int as with_purchases from "proj-dashboard-purchases" where kind = 'purchase'`)).rows[0];
    const s = (await db.query(`select status as k, count(*)::int as n, coalesce(sum(total_cost), 0) as total from "proj-dashboard-purchases" where kind = 'purchase' group by status`)).rows;
    const top = (await db.query(
      `select pr.project_code, pr.project_name, sum(pu.total_cost) as total from "proj-dashboard-purchases" pu join app_purchase_projects() pr on pr.project_id = pu.project_id
        where pu.kind = 'purchase' group by pr.project_code, pr.project_name order by total desc limit 5`,
    )).rows;
    const recent = (await db.query(
      `select pu.*, pr.project_code, pr.project_name from "proj-dashboard-purchases" pu join app_purchase_projects() pr on pr.project_id = pu.project_id where pu.kind = 'purchase' order by pu.updated_at desc limit 5`,
    )).rows;
    const sc = (await db.query(`select count(*)::int as n, coalesce(sum(total_cost), 0) as total from "proj-dashboard-purchases" where kind = 'subcontract'`)).rows[0];
    return {
      subContracts: sc.n as number, subContractTotal: Number(sc.total),
      wonProjects: proj, purchases: t.n as number, total: Number(t.total), projectsWithPurchases: t.with_purchases as number,
      open: PURCHASE_STATUSES.filter((k) => k === "planned" || k === "ordered").reduce((a, k) => a + (s.find((r) => r.k === k)?.n ?? 0), 0),
      byStatus: PURCHASE_STATUSES.map((k) => ({ status: k, n: (s.find((r) => r.k === k)?.n as number | undefined) ?? 0, total: Number(s.find((r) => r.k === k)?.total ?? 0) })),
      top: top.map((r) => ({ code: r.project_code as string, name: r.project_name as string, total: Number(r.total) })),
      recent: recent.map((r) => ({ ...map(r), projectCode: r.project_code as string, projectName: r.project_name as string })),
    };
  });
}
