import "server-only";
import { withUser } from "@/lib/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";
import { MAX_BILLS_PER_PROJECT, asBillKind, billHeading, billSchema, type BillKind } from "@/lib/bills-schema";
import { assertPerm, type SessionUser } from "@/server/session-user";
import { diff, logActivity } from "@/server/activity";

export type Bill = { id: string; projectId: string; kind: BillKind; no: number; date: string | null; amount: string; remarks: string | null; updatedAt: string };
export type BillProject = {
  id: string; code: string; name: string; client: string; value: number | null; advance: Bill | null; bills: Bill[];
  advanceAmount: number; billed: number; total: number; balance: number | null; monthTotal: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const SORTS: Record<string, string> = { code: "pr.project_code", name: "pr.project_name", client: "pr.client", value: "pr.project_value", advance: "advance", total: "total", balance: "balance", updated: "last_update" };

const canView = (u: SessionUser) => hasPerm(u, PERMS.projectViewContractValue) || hasPerm(u, PERMS.accountsView) || hasPerm(u, PERMS.accountsManage);
function parse(raw: unknown) {
  const r = billSchema.safeParse(raw);
  if (!r.success) {
    const fe: Record<string, string> = {};
    r.error.issues.forEach((i) => (fe[String(i.path[0])] ??= i.message));
    throw new ValidationError("Please correct the highlighted fields.", fe);
  }
  return r.data;
}
const nul = (s: string) => (s ? s : null);
const map = (x: Record<string, unknown>): Bill => ({
  id: x.id as string, projectId: x.project_id as string, kind: asBillKind(x.kind), no: x.bill_no as number, date: (x.bill_date as string | null) ?? null,
  amount: String(x.amount), remarks: (x.remarks as string | null) ?? null, updatedAt: x.updated_at as string,
});
const comparable = (b: { date: string | null; amount: string; remarks: string | null }) => ({ date: b.date ?? "", amount: String(Number(b.amount)), remarks: b.remarks ?? "" });
const label = (b: { kind: BillKind; no: number }) => (b.kind === "advance" ? "Advance paid" : billHeading(b.no));

/** Won projects with project value, advance paid and billings. `month` (YYYY-MM) keeps projects billed in that month and fills monthTotal. */
export async function listBillProjects(user: SessionUser, opts: { q?: string; month?: string; page: number; pageSize: number; sort: string; dir: "asc" | "desc" }) {
  if (!canView(user)) throw new ForbiddenError();
  const params: unknown[] = [];
  const where: string[] = [];
  const q = opts.q?.trim();
  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    where.push(`(pr.project_code ilike $${params.length} or pr.project_name ilike $${params.length} or pr.client ilike $${params.length})`);
  }
  const month = opts.month && MONTH.test(opts.month) ? opts.month : "";
  params.push(month || "0000-00");
  const mp = `$${params.length}`;
  const monthExpr = `to_char(b.bill_date, 'YYYY-MM') = ${mp}`;
  const having = month ? `having count(b.id) filter (where ${monthExpr}) > 0` : "";
  const w = where.length ? `where ${where.join(" and ")}` : "";
  const order = `${SORTS[opts.sort] ?? SORTS.updated} ${opts.dir === "asc" ? "asc" : "desc"} nulls last, pr.project_code`;
  return withUser(user.id, async (db) => {
    const r = await db.query(
      `select pr.project_id, pr.project_code, pr.project_name, pr.client, pr.project_value, count(*) over()::int as total_rows,
              coalesce(sum(b.amount) filter (where b.kind = 'advance'), 0) as advance,
              coalesce(sum(b.amount) filter (where b.kind = 'bill'), 0) as billed,
              coalesce(sum(b.amount), 0) as total,
              coalesce(sum(b.amount) filter (where ${monthExpr}), 0) as month_total,
              pr.project_value - coalesce(sum(b.amount), 0) as balance, max(b.updated_at) as last_update
         from app_bill_projects() pr left join "proj-dashboard-project-bills" b on b.project_id = pr.project_id
         ${w} group by pr.project_id, pr.project_code, pr.project_name, pr.client, pr.project_value ${having}
        order by ${order} limit ${opts.pageSize} offset ${(opts.page - 1) * opts.pageSize}`,
      params,
    );
    const ids = r.rows.map((x) => x.project_id as string);
    const rows = ids.length ? (await db.query(`select * from "proj-dashboard-project-bills" where project_id = any($1::uuid[]) order by project_id, kind, bill_no`, [ids])).rows.map(map) : [];
    const items: BillProject[] = r.rows.map((x) => {
      const mine = rows.filter((b) => b.projectId === x.project_id);
      return {
        id: x.project_id, code: x.project_code, name: x.project_name, client: x.client, value: x.project_value === null ? null : Number(x.project_value),
        advance: mine.find((b) => b.kind === "advance") ?? null, bills: mine.filter((b) => b.kind === "bill"),
        advanceAmount: Number(x.advance), billed: Number(x.billed), total: Number(x.total), balance: x.balance === null ? null : Number(x.balance), monthTotal: Number(x.month_total),
      };
    });
    return { items, total: r.rows[0]?.total_rows ?? 0, page: opts.page, pageSize: opts.pageSize, month };
  });
}

/** One project's advance and billings (used by the dialog). */
export async function listProjectBills(user: SessionUser, projectId: string) {
  if (!canView(user)) throw new ForbiddenError();
  if (!UUID.test(projectId)) throw new NotFoundError();
  return withUser(user.id, async (db) => {
    const p = (await db.query(`select project_code as code, project_name as name, client, project_value as value from app_bill_projects() where project_id = $1`, [projectId])).rows[0];
    if (!p) throw new ConflictError("Project bills are recorded on Won projects only.");
    const rows = (await db.query(`select * from "proj-dashboard-project-bills" where project_id = $1 order by kind, bill_no`, [projectId])).rows.map(map);
    const advance = rows.find((b) => b.kind === "advance") ?? null;
    const bills = rows.filter((b) => b.kind === "bill");
    const total = rows.reduce((t, b) => t + Number(b.amount), 0);
    const byMonth = new Map<string, number>();
    for (const b of rows) {
      const k = b.date ? b.date.slice(0, 7) : "none";
      byMonth.set(k, (byMonth.get(k) ?? 0) + Number(b.amount));
    }
    return {
      code: p.code as string, name: p.name as string, client: p.client as string, value: p.value === null ? null : Number(p.value), canManage: hasPerm(user, PERMS.projectEditContractValue),
      advance, bills, total, balance: p.value === null ? null : Number(p.value) - total,
      months: [...byMonth.entries()].sort(([a], [b]) => (a === "none" ? 1 : b === "none" ? -1 : a.localeCompare(b))).map(([month, amount]) => ({ month, amount })),
    };
  });
}

async function assertWon(db: Parameters<Parameters<typeof withUser>[1]>[0], projectId: string) {
  if (!UUID.test(projectId)) throw new NotFoundError();
  const p = (await db.query(`select project_code as code, project_name as name from app_bill_projects() where project_id = $1`, [projectId])).rows[0];
  if (!p) throw new ConflictError("Bills can only be recorded on Won projects.");
  return p as { code: string; name: string };
}

/** Add a billing, or set the (single) advance paid of a project. */
export async function createBill(user: SessionUser, projectId: string, raw: unknown, kindIn: BillKind = "bill") {
  assertPerm(user, PERMS.projectEditContractValue);
  const kind = asBillKind(kindIn);
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const p = await assertWon(db, projectId);
    await db.query(`select pg_advisory_xact_lock(hashtext($1))`, [`proj-dashboard-bill-${projectId}`]);
    let no = 0;
    if (kind === "advance") {
      if ((await db.query(`select 1 from "proj-dashboard-project-bills" where project_id = $1 and kind = 'advance'`, [projectId])).rowCount) throw new ConflictError("Advance paid is already recorded – edit it instead.");
    } else {
      const n = (await db.query(`select coalesce(max(bill_no), 0)::int as m, count(*)::int as c from "proj-dashboard-project-bills" where project_id = $1 and kind = 'bill'`, [projectId])).rows[0];
      if (n.c >= MAX_BILLS_PER_PROJECT) throw new ValidationError(`A project can have at most ${MAX_BILLS_PER_PROJECT} billings.`);
      no = n.m + 1;
    }
    const r = await db.query(
      `insert into "proj-dashboard-project-bills" (project_id, kind, bill_no, bill_date, amount, remarks, created_by, updated_by) values ($1,$2,$3,$4,$5,$6,$7,$7) returning id`,
      [projectId, kind, no, nul(i.billDate), i.amount, nul(i.remarks), user.id],
    );
    await logActivity(db, user, {
      action: "bill.create", entityType: "bill", entityId: r.rows[0].id, projectId,
      summary: `${label({ kind, no })} recorded for ${p.code} – ${p.name}: ${Number(i.amount)}`, next: i,
    });
    return { id: r.rows[0].id as string, no };
  });
}

export async function updateBill(user: SessionUser, id: string, raw: unknown) {
  assertPerm(user, PERMS.projectEditContractValue);
  if (!UUID.test(id)) throw new NotFoundError();
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const row = (await db.query(`select * from "proj-dashboard-project-bills" where id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    const u = await db.query(`update "proj-dashboard-project-bills" set bill_date=$2, amount=$3, remarks=$4, updated_by=$5 where id=$1`, [id, nul(i.billDate), i.amount, nul(i.remarks), user.id]);
    if (u.rowCount === 0) throw new ForbiddenError();
    const d = diff(comparable(cur), comparable({ date: nul(i.billDate), amount: i.amount, remarks: nul(i.remarks) }));
    if (d.changed.length)
      await logActivity(db, user, {
        action: "bill.update", entityType: "bill", entityId: id, projectId: cur.projectId,
        summary: `${label(cur)} updated (${d.changed.join(", ")})`, previous: d.previous, next: d.next,
      });
    return { id, projectId: cur.projectId };
  });
}

export async function deleteBill(user: SessionUser, id: string) {
  assertPerm(user, PERMS.projectEditContractValue);
  if (!UUID.test(id)) throw new NotFoundError();
  return withUser(user.id, async (db) => {
    const row = (await db.query(`select * from "proj-dashboard-project-bills" where id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    const d = await db.query(`delete from "proj-dashboard-project-bills" where id = $1`, [id]);
    if (d.rowCount === 0) throw new ForbiddenError();
    if (cur.kind === "bill")
      await db.query(
        `update "proj-dashboard-project-bills" p set bill_no = r.rn from (select id, row_number() over (order by bill_no)::int as rn from "proj-dashboard-project-bills" where project_id = $1 and kind = 'bill') r
          where p.id = r.id and p.bill_no <> r.rn`,
        [cur.projectId],
      );
    await logActivity(db, user, {
      action: "bill.delete", entityType: "bill", entityId: id, projectId: cur.projectId,
      summary: `${label(cur)} deleted (${Number(cur.amount)})`, previous: comparable(cur),
    });
  });
}
