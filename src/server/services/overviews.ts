import "server-only";
import { withUser, type Row } from "@/lib/db";
import { ForbiddenError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";
import { PROJECT_STATUSES } from "@/lib/constants";
import { ASSET_CATEGORIES, ASSET_STATUSES, STAFF_STATUSES } from "@/lib/hr-constants";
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
    // deadlines of projects that are still open (planning / active / on hold)
    const open = `${where} and p.status in ('planning','active','on_hold')`;
    const dl = (await db.query(
      `select count(*) filter (where p.expected_completion < current_date)::int as overdue,
              count(*) filter (where p.expected_completion >= current_date and p.expected_completion <= current_date + 7)::int as due7,
              count(*) filter (where p.expected_completion >= current_date and p.expected_completion <= current_date + 30)::int as due30,
              count(*) filter (where p.expected_completion is null)::int as none
         from "proj-dashboard-projects" p where ${open}`,
    )).rows[0];
    const dlList = (await db.query(
      `select p.id, p.code, p.name, p.status, p.expected_completion, (p.expected_completion - current_date)::int as days
         from "proj-dashboard-projects" p where ${open} and p.expected_completion is not null order by p.expected_completion limit 6`,
    )).rows;
    return {
      deadlines: { overdue: dl.overdue as number, due7: dl.due7 as number, due30: dl.due30 as number, none: dl.none as number,
        upcoming: dlList.map((x) => ({ id: x.id as string, code: x.code as string, name: x.name as string, status: x.status as string, date: x.expected_completion as string, days: x.days as number })) },
      total: t.total as number, avgProgress: t.avg_progress as number, documents: docs, byStatus: fill(PROJECT_STATUSES, s),
      recent: recent.map((x) => ({ id: x.id as string, code: x.code as string, name: x.name as string, status: x.status as string, progress: x.progress as number })),
    };
  });
}
