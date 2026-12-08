import "server-only";
import { withUser } from "@/lib/db";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL, monthLabel, type ExpenseCategory } from "@/lib/accounts-constants";
import { expenseSchema } from "@/lib/accounts-schema";
import { assertPerm, type SessionUser } from "@/server/session-user";
import { diff, logActivity } from "@/server/activity";

export type Expense = { id: string; month: string; category: ExpenseCategory; description: string | null; amount: string; updatedAt: string };

const SORTS: Record<string, string> = { month: "e.expense_month", category: "e.category", description: "e.description", amount: "e.amount", updated: "e.updated_at" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertView(user: SessionUser) {
  if (!hasPerm(user, PERMS.accountsView) && !hasPerm(user, PERMS.accountsManage)) throw new ForbiddenError();
}
function parse(raw: unknown) {
  const r = expenseSchema.safeParse(raw);
  if (!r.success) {
    const fe: Record<string, string> = {};
    r.error.issues.forEach((i) => (fe[String(i.path[0])] ??= i.message));
    throw new ValidationError("Please correct the highlighted fields.", fe);
  }
  return r.data;
}
const map = (x: Record<string, unknown>): Expense => ({
  id: x.id as string, month: String(x.expense_month).slice(0, 7), category: x.category as ExpenseCategory, description: x.description as string | null,
  amount: String(x.amount), updatedAt: x.updated_at as string,
});
const comparable = (e: { month: string; category: string; description: string | null; amount: string }) => ({
  month: e.month, category: e.category, description: e.description ?? "", amount: String(Number(e.amount)),
});

export async function listExpenses(user: SessionUser, opts: { q?: string; month?: string; category?: string; page: number; pageSize: number; sort: string; dir: "asc" | "desc" }) {
  assertView(user);
  const where: string[] = [];
  const params: unknown[] = [];
  const q = opts.q?.trim();
  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    where.push(`e.description ilike $${params.length}`);
  }
  if (opts.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(opts.month)) {
    params.push(`${opts.month}-01`);
    where.push(`e.expense_month = $${params.length}::date`);
  }
  if (opts.category && (EXPENSE_CATEGORIES as readonly string[]).includes(opts.category)) {
    params.push(opts.category);
    where.push(`e.category = $${params.length}`);
  }
  const w = where.length ? `where ${where.join(" and ")}` : "";
  const order = `${SORTS[opts.sort] ?? SORTS.month} ${opts.dir === "asc" ? "asc" : "desc"} nulls last, e.updated_at desc`;
  return withUser(user.id, async (db) => {
    const t = (await db.query(`select count(*)::int as n, coalesce(sum(amount), 0) as sum from "proj-dashboard-company-expenses" e ${w}`, params)).rows[0];
    const rows = (await db.query(
      `select e.* from "proj-dashboard-company-expenses" e ${w} order by ${order} limit ${opts.pageSize} offset ${(opts.page - 1) * opts.pageSize}`, params,
    )).rows;
    return { items: rows.map(map), total: t.n as number, sum: Number(t.sum), page: opts.page, pageSize: opts.pageSize };
  });
}

export async function createExpense(user: SessionUser, raw: unknown) {
  assertPerm(user, PERMS.accountsManage);
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const r = await db.query(
      `insert into "proj-dashboard-company-expenses" (expense_month, category, description, amount, created_by, updated_by) values ($1,$2,$3,$4,$5,$5) returning id`,
      [`${i.month}-01`, i.category, i.description || null, i.amount, user.id],
    );
    await logActivity(db, user, {
      action: "expense.create", entityType: "expense", entityId: r.rows[0].id,
      summary: `Added ${EXPENSE_CATEGORY_LABEL[i.category]} expense for ${monthLabel(i.month)}: ${Number(i.amount)}`, next: i,
    });
    return { id: r.rows[0].id as string };
  });
}

export async function updateExpense(user: SessionUser, id: string, raw: unknown) {
  assertPerm(user, PERMS.accountsManage);
  if (!UUID.test(id)) throw new NotFoundError();
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const row = (await db.query(`select * from "proj-dashboard-company-expenses" e where e.id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    const u = await db.query(
      `update "proj-dashboard-company-expenses" set expense_month=$2, category=$3, description=$4, amount=$5, updated_by=$6 where id=$1`,
      [id, `${i.month}-01`, i.category, i.description || null, i.amount, user.id],
    );
    if (u.rowCount === 0) throw new ForbiddenError();
    const d = diff(comparable(cur), comparable(i));
    if (d.changed.length)
      await logActivity(db, user, {
        action: "expense.update", entityType: "expense", entityId: id,
        summary: `Updated ${EXPENSE_CATEGORY_LABEL[i.category]} expense for ${monthLabel(i.month)} (${d.changed.join(", ")})`, previous: d.previous, next: d.next,
      });
    return { id };
  });
}

export async function deleteExpense(user: SessionUser, id: string) {
  assertPerm(user, PERMS.accountsManage);
  if (!UUID.test(id)) throw new NotFoundError();
  return withUser(user.id, async (db) => {
    const row = (await db.query(`select * from "proj-dashboard-company-expenses" e where e.id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    const d = await db.query(`delete from "proj-dashboard-company-expenses" where id = $1`, [id]);
    if (d.rowCount === 0) throw new ForbiddenError();
    await logActivity(db, user, {
      action: "expense.delete", entityType: "expense", entityId: id,
      summary: `Deleted ${EXPENSE_CATEGORY_LABEL[cur.category]} expense for ${monthLabel(cur.month)}: ${Number(cur.amount)}`, previous: comparable(cur),
    });
  });
}

/** Key numbers for the Accounts overview. Payroll is only included for users who may see HR (salary) data. */
export async function getAccountsOverview(user: SessionUser) {
  assertView(user);
  const canSeePayroll = hasPerm(user, PERMS.hrView) || hasPerm(user, PERMS.hrManage);
  return withUser(user.id, async (db) => {
    const sum = async (cond: string) => Number((await db.query(`select coalesce(sum(amount),0) as s from "proj-dashboard-company-expenses" where ${cond}`)).rows[0].s);
    const thisMonth = await sum(`expense_month = date_trunc('month', current_date)::date`);
    const lastMonth = await sum(`expense_month = (date_trunc('month', current_date) - interval '1 month')::date`);
    const ytd = await sum(`expense_month >= date_trunc('year', current_date)::date and expense_month <= date_trunc('month', current_date)::date`);
    const byCategory = (await db.query(
      `select category as k, sum(amount) as s from "proj-dashboard-company-expenses" where expense_month = date_trunc('month', current_date)::date group by category`,
    )).rows;
    const months = (await db.query(
      `select to_char(m.d, 'YYYY-MM') as k, coalesce(sum(e.amount), 0) as s
         from generate_series(date_trunc('month', current_date) - interval '5 months', date_trunc('month', current_date), interval '1 month') m(d)
         left join "proj-dashboard-company-expenses" e on e.expense_month = m.d::date group by m.d order by m.d desc`,
    )).rows;
    const recent = (await db.query(`select * from "proj-dashboard-company-expenses" e order by e.updated_at desc limit 5`)).rows;
    const pm = (await db.query(
      `select coalesce(sum(total_cost) filter (where status <> 'planned' and date_trunc('month', coalesce(purchase_date, created_at::date)) = date_trunc('month', current_date)), 0) as month,
              coalesce(sum(total_cost) filter (where status <> 'planned'), 0) as spend,
              coalesce(sum(total_cost) filter (where status <> 'planned' and kind = 'subcontract'), 0) as sub_spend, coalesce(sum(total_cost) filter (where status = 'paid'), 0) as paid,
              coalesce(sum(total_cost) filter (where status = 'planned'), 0) as planned
         from "proj-dashboard-purchases"`,
    )).rows[0];
    const topPurchases = (await db.query(
      `select pr.project_code, pr.project_name, sum(pu.total_cost) as spend from "proj-dashboard-purchases" pu join app_purchase_projects() pr on pr.project_id = pu.project_id
        where pu.status <> 'planned' group by pr.project_code, pr.project_name order by spend desc limit 5`,
    )).rows;
    const bl = (await db.query(
      `select coalesce(sum(amount), 0) as total, coalesce(sum(amount) filter (where kind = 'advance'), 0) as advance,
              coalesce(sum(amount) filter (where date_trunc('month', coalesce(bill_date, created_at::date)) = date_trunc('month', current_date)), 0) as month, count(distinct project_id)::int as projects
         from "proj-dashboard-project-bills"`,
    )).rows[0];
    const blValue = (await db.query(`select coalesce(sum(project_value), 0) as v, count(*)::int as n from app_bill_projects()`)).rows[0];
    const blTop = (await db.query(
      `select pr.project_code, pr.project_name, sum(b.amount) as total from "proj-dashboard-project-bills" b join app_bill_projects() pr on pr.project_id = b.project_id
        group by pr.project_code, pr.project_name order by total desc limit 5`,
    )).rows;
    const payroll = canSeePayroll
      ? Number((await db.query(`select coalesce(sum(coalesce(salary,0) + coalesce(other_expenses,0)),0) as s from "proj-dashboard-staff" where status = 'active'`)).rows[0].s)
      : null;
    return {
      thisMonth, lastMonth, ytd, payroll,
      purchases: { month: Number(pm.month), spend: Number(pm.spend), sub: Number(pm.sub_spend), paid: Number(pm.paid), due: Number(pm.spend) - Number(pm.paid), planned: Number(pm.planned),
        top: topPurchases.map((r) => ({ code: r.project_code as string, name: r.project_name as string, spend: Number(r.spend) })) },
      bills: { total: Number(bl.total), advance: Number(bl.advance), month: Number(bl.month), projects: bl.projects as number, value: Number(blValue.v), wonProjects: blValue.n as number,
        top: blTop.map((r) => ({ code: r.project_code as string, name: r.project_name as string, total: Number(r.total) })) },
      categories: EXPENSE_CATEGORIES.map((k) => ({ key: k, amount: Number(byCategory.find((r) => r.k === k)?.s ?? 0) })),
      months: months.map((r) => ({ month: r.k as string, amount: Number(r.s) })),
      recent: recent.map(map),
    };
  });
}
