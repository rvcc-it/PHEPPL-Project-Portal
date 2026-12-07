import "server-only";
import { withUser, type Db } from "@/lib/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";
import { STAFF_STATUSES, type StaffStatus } from "@/lib/hr-constants";
import { staffSchema } from "@/lib/hr-schema";
import { assertPerm, type SessionUser } from "@/server/session-user";
import { diff, logActivity } from "@/server/activity";

export type Staff = {
  id: string; empNo: string; fullName: string; email: string | null; phone: string | null; department: string | null; jobTitle: string | null;
  joiningDate: string | null; dateOfBirth: string | null; status: StaffStatus; remarks: string | null; salary: string | null; otherExpenses: string | null; assetCount: number; updatedAt: string;
};

const SORTS: Record<string, string> = {
  empno: "s.emp_no", name: "s.full_name", email: "s.email", department: "s.department", title: "s.job_title", joining: "s.joining_date",
  dob: "s.date_of_birth", salary: "s.salary", expenses: "s.other_expenses", total: "(coalesce(s.salary,0) + coalesce(s.other_expenses,0))", status: "s.status", updated: "s.updated_at",
};
const SELECT = `select s.*, (select count(*)::int from "proj-dashboard-assets" a where a.assigned_to = s.id) as asset_count from "proj-dashboard-staff" s`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parse(raw: unknown) {
  const r = staffSchema.safeParse(raw);
  if (!r.success) {
    const fe: Record<string, string> = {};
    r.error.issues.forEach((i) => (fe[String(i.path[0])] ??= i.message));
    throw new ValidationError("Please correct the highlighted fields.", fe);
  }
  return r.data;
}
const nul = (s: string) => (s ? s : null);

function map(x: Record<string, unknown>): Staff {
  return {
    id: x.id as string, empNo: x.emp_no as string, fullName: x.full_name as string, email: x.email as string | null, phone: x.phone as string | null,
    department: x.department as string | null, jobTitle: x.job_title as string | null, joiningDate: x.joining_date as string | null,
    dateOfBirth: x.date_of_birth as string | null, status: x.status as StaffStatus, remarks: x.remarks as string | null,
    salary: x.salary as string | null, otherExpenses: x.other_expenses as string | null, assetCount: (x.asset_count as number) ?? 0, updatedAt: x.updated_at as string,
  };
}
const comparable = (s: Staff) => ({
  fullName: s.fullName, email: s.email ?? "", phone: s.phone ?? "", department: s.department ?? "", jobTitle: s.jobTitle ?? "",
  joiningDate: s.joiningDate ?? "", dateOfBirth: s.dateOfBirth ?? "", salary: s.salary ?? "", otherExpenses: s.otherExpenses ?? "", status: s.status, remarks: s.remarks ?? "",
});

function assertView(user: SessionUser) {
  if (!hasPerm(user, PERMS.hrView) && !hasPerm(user, PERMS.hrManage)) throw new ForbiddenError();
}

export async function listStaff(user: SessionUser, opts: { q?: string; status?: string; page: number; pageSize: number; sort: string; dir: "asc" | "desc" }) {
  assertView(user);
  const where: string[] = [];
  const params: unknown[] = [];
  const q = opts.q?.trim();
  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    const p = `$${params.length}`;
    where.push(`(s.emp_no ilike ${p} or s.full_name ilike ${p} or s.email ilike ${p} or s.department ilike ${p} or s.job_title ilike ${p} or s.phone ilike ${p})`);
  }
  if (opts.status && (STAFF_STATUSES as readonly string[]).includes(opts.status)) {
    params.push(opts.status);
    where.push(`s.status = $${params.length}`);
  }
  const w = where.length ? `where ${where.join(" and ")}` : "";
  const order = `${SORTS[opts.sort] ?? SORTS.updated} ${opts.dir === "asc" ? "asc" : "desc"} nulls last, s.emp_no desc`;
  return withUser(user.id, async (db) => {
    const total = (await db.query(`select count(*)::int as n from "proj-dashboard-staff" s ${w}`, params)).rows[0].n as number;
    const rows = (await db.query(`${SELECT} ${w} order by ${order} limit ${opts.pageSize} offset ${(opts.page - 1) * opts.pageSize}`, params)).rows;
    return { items: rows.map(map), total, page: opts.page, pageSize: opts.pageSize };
  });
}

export async function getStaff(user: SessionUser, id: string): Promise<Staff> {
  assertView(user);
  if (!UUID.test(id)) throw new NotFoundError();
  return withUser(user.id, async (db) => {
    const r = (await db.query(`${SELECT} where s.id = $1`, [id])).rows[0];
    if (!r) throw new NotFoundError();
    return map(r);
  });
}

/** Employees to pick from when assigning an asset (active and on-leave staff). */
export async function listStaffOptions(user: SessionUser, includeId?: string | null) {
  assertView(user);
  return withUser(user.id, async (db) =>
    (await db.query(
      `select id, emp_no, full_name, department from "proj-dashboard-staff" where status <> 'resigned' or id = $1 order by full_name`,
      [includeId && UUID.test(includeId) ? includeId : null],
    )).rows.map((r) => ({ id: r.id as string, empNo: r.emp_no as string, name: r.full_name as string, department: r.department as string | null })),
  );
}

async function nextEmpNo(db: Db) {
  await db.query(`select pg_advisory_xact_lock(hashtext('proj-dashboard-emp-no'))`);
  const r = await db.query(`select coalesce(max(substring(emp_no from '[0-9]+$')::int), 0) + 1 as n from "proj-dashboard-staff"`);
  return `PHEPPL-${String(r.rows[0].n).padStart(3, "0")}`;
}

export async function createStaff(user: SessionUser, raw: unknown) {
  assertPerm(user, PERMS.hrManage);
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const empNo = await nextEmpNo(db);
    const r = await db.query(
      `insert into "proj-dashboard-staff" (emp_no, full_name, email, phone, department, job_title, joining_date, date_of_birth, status, remarks, salary, other_expenses, created_by, updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$12,$13,$11,$11) returning id`,
      [empNo, i.fullName, nul(i.email), nul(i.phone), nul(i.department), nul(i.jobTitle), nul(i.joiningDate), nul(i.dateOfBirth), i.status, nul(i.remarks), user.id, nul(i.salary), nul(i.otherExpenses)],
    );
    await logActivity(db, user, { action: "staff.create", entityType: "staff", entityId: r.rows[0].id, summary: `Added employee ${empNo} – ${i.fullName}`, next: i });
    return { id: r.rows[0].id as string, empNo };
  });
}

export async function updateStaff(user: SessionUser, id: string, raw: unknown) {
  assertPerm(user, PERMS.hrManage);
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const row = (await db.query(`${SELECT} where s.id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    const u = await db.query(
      `update "proj-dashboard-staff" set full_name=$2, email=$3, phone=$4, department=$5, job_title=$6, joining_date=$7, date_of_birth=$8, status=$9, remarks=$10, updated_by=$11, salary=$12, other_expenses=$13 where id=$1`,
      [id, i.fullName, nul(i.email), nul(i.phone), nul(i.department), nul(i.jobTitle), nul(i.joiningDate), nul(i.dateOfBirth), i.status, nul(i.remarks), user.id, nul(i.salary), nul(i.otherExpenses)],
    );
    if (u.rowCount === 0) throw new ForbiddenError();
    const d = diff(comparable(cur), i);
    if (d.changed.length)
      await logActivity(db, user, {
        action: "staff.update", entityType: "staff", entityId: id, summary: `Updated employee ${cur.empNo} – ${i.fullName} (${d.changed.join(", ")})`,
        previous: d.previous, next: d.next,
      });
    return { id };
  });
}

export async function deleteStaff(user: SessionUser, id: string) {
  assertPerm(user, PERMS.hrManage);
  return withUser(user.id, async (db) => {
    const row = (await db.query(`${SELECT} where s.id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    if (cur.assetCount > 0) throw new ConflictError(`${cur.fullName} still has ${cur.assetCount} asset(s) assigned. Reassign or return them first.`);
    const d = await db.query(`delete from "proj-dashboard-staff" where id = $1`, [id]);
    if (d.rowCount === 0) throw new ForbiddenError();
    await logActivity(db, user, { action: "staff.delete", entityType: "staff", entityId: id, summary: `Deleted employee ${cur.empNo} – ${cur.fullName}`, previous: comparable(cur) });
  });
}
