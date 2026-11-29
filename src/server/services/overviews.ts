import "server-only";
import { withUser, type Row } from "@/lib/db";
import { ForbiddenError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";
import { PROJECT_STATUSES } from "@/lib/constants";
import { ASSET_CATEGORIES, ASSET_STATUSES, STAFF_STATUSES } from "@/lib/hr-constants";
import { TENDER_STATUSES, departmentOf, type TenderWorkType } from "@/lib/tender-constants";
import type { SessionUser } from "@/server/session-user";

export type Count = { key: string; n: number };
const fill = (keys: readonly string[], rows: Row[]): Count[] => keys.map((key) => ({ key, n: (rows.find((r) => r.k === key)?.n as number | undefined) ?? 0 }));

export async function getHrOverview(user: SessionUser) {
  if (!hasPerm(user, PERMS.hrView) && !hasPerm(user, PERMS.hrManage)) throw new ForbiddenError();
  return withUser(user.id, async (db) => {
    const s = (await db.query(`select status as k, count(*)::int as n from "proj-dashboard-staff" group by status`)).rows;
    const c = (await db.query(`select category as k, count(*)::int as n from "proj-dashboard-assets" group by category`)).rows;
    const a = (await db.query(`select status as k, count(*)::int as n from "proj-dashboard-assets" group by status`)).rows;
    const assigned = (await db.query(`select count(*)::int as n from "proj-dashboard-assets" where assigned_to is not null`)).rows[0].n as number;
    const recentStaff = (await db.query(`select id, emp_no, full_name, department, joining_date from "proj-dashboard-staff" order by created_at desc limit 5`)).rows;
    const staff = fill(STAFF_STATUSES, s);
    const assets = fill(ASSET_STATUSES, a);
    return {
      staffTotal: staff.reduce((t, x) => t + x.n, 0), staff,
      assetTotal: assets.reduce((t, x) => t + x.n, 0), assets, categories: fill(ASSET_CATEGORIES, c), assigned,
      recentStaff: recentStaff.map((x) => ({ id: x.id as string, empNo: x.emp_no as string, name: x.full_name as string, department: x.department as string | null, joiningDate: x.joining_date as string | null })),
    };
  });
}

/** Company-wide snapshot for the main dashboard; each block only appears for users allowed to see that module. */
export async function getExecutiveSummary(user: SessionUser) {
  const canTender = hasPerm(user, PERMS.tenderView) || hasPerm(user, PERMS.tenderManage);
  const canHr = hasPerm(user, PERMS.hrView) || hasPerm(user, PERMS.hrManage);
  if (!canTender && !canHr) return { tender: null, hr: null };
  return withUser(user.id, async (db) => {
    let tender = null;
    if (canTender) {
      const rows = (await db.query(
        `select status, work_type, count(*)::int as n, coalesce(sum(expected_cost),0)::float8 as cost from "proj-dashboard-tenders" group by status, work_type`,
      )).rows;
      const sum = (f: (r: Row) => boolean, k: "n" | "cost") => rows.filter(f).reduce((a, r) => a + Number(r[k]), 0);
      const won = (r: Row) => r.status === "won";
      const open = (r: Row) => r.status !== "won" && r.status !== "lost";
      const dept = (d: "design" | "production") => (r: Row) => open(r) && departmentOf(r.work_type as TenderWorkType) === d;
      const wonN = sum(won, "n"), lostN = sum((r) => r.status === "lost", "n");
      tender = {
        total: sum(() => true, "n"), won: wonN, lost: lostN, open: sum(open, "n"),
        awarded: sum(won, "cost"), pipeline: sum(open, "cost"), lostValue: sum((r) => r.status === "lost", "cost"),
        winRate: wonN + lostN ? Math.round((wonN / (wonN + lostN)) * 100) : null,
        stages: TENDER_STATUSES.map((s) => ({ status: s, n: sum((r) => r.status === s, "n"), value: sum((r) => r.status === s, "cost") })),
        designOpen: sum(dept("design"), "n"), productionOpen: sum(dept("production"), "n"),
      };
    }
    let hr = null;
    if (canHr) {
      const r = (await db.query(
        `select (select count(*)::int from "proj-dashboard-staff" where status = 'active') as staff,
                (select count(*)::int from "proj-dashboard-assets") as assets,
                (select count(*)::int from "proj-dashboard-assets" where assigned_to is not null) as assigned`,
      )).rows[0];
      hr = { staff: r.staff as number, assets: r.assets as number, assigned: r.assigned as number };
    }
    return { tender, hr };
  });
}

/** Projects that came from a Won marketing / tender record. */
export async function getProjectsOverview(user: SessionUser) {
  return withUser(user.id, async (db) => {
    const where = `p.deleted_at is null and p.is_archived = false and p.tender_id is not null`;
    const s = (await db.query(`select p.status as k, count(*)::int as n from "proj-dashboard-projects" p where ${where} group by p.status`)).rows;
    const t = (await db.query(`select coalesce(round(avg(p.progress)),0)::int as avg_progress, count(*)::int as total from "proj-dashboard-projects" p where ${where}`)).rows[0];
    const docs = (await db.query(
      `select count(*)::int as n from "proj-dashboard-documents" d join "proj-dashboard-projects" p on p.id = d.project_id where d.deleted_at is null and ${where}`,
    )).rows[0].n as number;
    const recent = (await db.query(
      `select p.id, p.code, p.name, p.status, p.progress, p.updated_at from "proj-dashboard-projects" p where ${where} order by p.updated_at desc limit 6`,
    )).rows;
    return {
      total: t.total as number, avgProgress: t.avg_progress as number, documents: docs, byStatus: fill(PROJECT_STATUSES, s),
      recent: recent.map((x) => ({ id: x.id as string, code: x.code as string, name: x.name as string, status: x.status as string, progress: x.progress as number })),
    };
  });
}
