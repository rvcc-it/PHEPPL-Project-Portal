import { Activity, CheckCircle2, Clock, Factory, Link2, ListChecks, PencilRuler, Trophy } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { ModuleOverview } from "@/components/common/module-overview";
import { DepartmentTable } from "@/components/departments/department-table";
import { requirePageUser } from "@/server/auth";
import { canManageDepartment, canViewDepartment, getRecordOverview, listDepartment } from "@/server/services/departments";
import { listParams, str, type SP } from "@/lib/search-params";
import { TENDER_STATUS_BADGE, TENDER_STATUS_LABEL, TENDER_WORK_TYPE_LABEL, type Department } from "@/lib/tender-constants";

const COPY = {
  design: {
    name: "Design Department", short: "Design", base: "/design", icon: PencilRuler, noun: "design records",
    scope: "every record from Marketing & Tender, worked stage by stage (one action per meeting).",
  },
  production: {
    name: "Production Department", short: "Production", base: "/production", icon: Factory, noun: "production records",
    scope: "Won records the Design Department has sent to Production, worked stage by stage.",
  },
} as const;

/** Overview page of a department: counts by status, latest records and a shortcut to its list. */
export async function DepartmentOverviewPage({ dept }: { dept: Department }) {
  const user = await requirePageUser();
  if (!canViewDepartment(user, dept)) return <ForbiddenNotice />;
  const c = COPY[dept];
  const o = await getRecordOverview(user, dept);
  const won = o.byStatus.find((s) => s.status === "won")?.n ?? 0;
  const open = o.total - won - (o.byStatus.find((s) => s.status === "lost")?.n ?? 0);
  return (
    <>
      <PageHeader title={`${c.name} – Overview`} description={`Records for ${c.scope}`} />
      <ModuleOverview
        stats={[
          { label: "Records", value: o.total, hint: "All records for this department", icon: ListChecks },
          { label: "Open", value: open, hint: "Not yet won or lost", icon: Activity },
          { label: "Won", value: won, hint: "Converted to projects", icon: Trophy, tone: "good" },
          { label: "Links added", value: o.links, icon: Link2 },
          { label: "Task actions – Pending", value: o.pending, hint: `Records currently with ${c.short}`, icon: Clock, tone: o.pending > 0 ? "warn" : "good" },
          { label: "Task actions – Completed", value: o.completed, hint: "Records now with another department", icon: CheckCircle2, tone: "good" },
        ]}
        breakdowns={[
          { title: "Task actions", rows: [{ label: "Pending", value: o.pending, text: `${o.pending}`, badge: "bg-amber-500/10 text-amber-600 dark:text-amber-300" }, { label: "Completed", value: o.completed, text: `${o.completed}`, badge: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300" }] },
          { title: "Records by status", rows: o.byStatus.map((s) => ({ label: TENDER_STATUS_LABEL[s.status], value: s.n, badge: TENDER_STATUS_BADGE[s.status] })) },
          { title: "Pending actions (with this department)", rows: o.pendingList.length ? o.pendingList.map((p) => ({ label: `${p.code} – ${p.name}`, value: 1, text: p.actionNeeded ? p.actionNeeded.slice(0, 40) : "—" })) : [{ label: "Nothing pending", value: 0, text: "—" }] },
        ]}
        recent={{
          title: "Recently updated", href: c.base, empty: "No records yet.",
          items: o.recent.map((r) => ({
            href: c.base, title: `${r.code} – ${r.name}`,
            sub: r.workType === "other" ? `Others – ${r.workTypeOther ?? ""}` : TENDER_WORK_TYPE_LABEL[r.workType],
            badge: { label: TENDER_STATUS_LABEL[r.status], className: TENDER_STATUS_BADGE[r.status] },
          })),
        }}
        links={[{ href: c.base, label: `${c.name} records`, description: "Open the list, update actions and add drive links", icon: c.icon }]}
      />
    </>
  );
}

/** The department's list of records with their files. */
export async function DepartmentListPage({ dept, searchParams }: { dept: Department; searchParams: Promise<SP> }) {
  const user = await requirePageUser();
  if (!canViewDepartment(user, dept)) return <ForbiddenNotice />;
  const c = COPY[dept];
  const sp = await searchParams;
  const data = await listDepartment(user, dept, { q: str(sp.q), status: str(sp.status), ...listParams(sp, "updated") });
  return (
    <>
      <PageHeader title={dept === "design" ? "Design Projects" : "Production Projects"} description={`${c.name}: ${c.scope}`} />
      <DepartmentTable items={data.items} total={data.total} page={data.page} pageSize={data.pageSize} noun={c.noun} canManage={canManageDepartment(user, dept)} dept={dept} />
    </>
  );
}

