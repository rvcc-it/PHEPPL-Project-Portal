import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlarmClock, AlertTriangle, CalendarClock } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { StatusBadge } from "@/components/common/status-badge";
import { FilterPanel } from "@/components/dashboard/filter-panel";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import { ActivityLine, ChartCard, DonutChart, HBarChart, UploadsBar } from "@/components/dashboard/charts";
import { TimelineChart } from "@/components/dashboard/timeline";
import { ProjectsTable } from "@/components/projects/projects-table";
import { requirePageUser } from "@/server/auth";
import { getDashboard } from "@/server/services/dashboard";
import { getFilterOptions, listProjects } from "@/server/services/projects";
import { listSavedFilters } from "@/server/services/saved-filters";
import { parseFilters } from "@/lib/filters";
import { buildNav } from "@/components/layout/nav";
import { PERMS, hasPerm, hasProjectAccess } from "@/lib/permissions";
import { listParams, type SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Overview" };

export default async function OverviewPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePageUser();
  // department-only roles have no project dashboard: send them to their own section
  if (!hasProjectAccess(user)) redirect(buildNav(user)[0]?.href ?? "/notifications");
  const sp = await searchParams;
  const filters = parseFilters(new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : v ? [[k, v]] : []))));
  const lp = listParams(sp, "updated");

  const [data, table, options, saved] = await Promise.all([
    getDashboard(user, filters),
    listProjects(user, filters, lp),
    getFilterOptions(user),
    hasPerm(user, PERMS.filterSave) ? listSavedFilters(user, "dashboard") : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader
        title="Overview"
        description={`Welcome back, ${user.fullName.split(" ")[0]}. Here is the current state of ${hasPerm(user, PERMS.projectViewAll) ? "all company projects" : "your projects"}.`}
      />
      <FilterPanel options={options} saved={saved} canSave={hasPerm(user, PERMS.filterSave)} scope="dashboard" />
      <KpiCards k={data.kpis} filters={filters} />

      <section className="mb-6 rounded-xl border bg-card p-4 shadow-card">
        <header className="mb-3 flex items-center gap-2">
          <CalendarClock className="size-4 text-primary" />
          <h3 className="text-sm font-semibold">Project deadlines</h3>
          <span className="text-xs text-muted-foreground">open projects, by expected completion date</span>
        </header>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Overdue", value: data.deadlines.overdue, tone: data.deadlines.overdue > 0 ? "text-rose-600 dark:text-rose-400" : "" },
            { label: "Due in 7 days", value: data.deadlines.due7, tone: data.deadlines.due7 > 0 ? "text-amber-600 dark:text-amber-400" : "" },
            { label: "Due in 30 days", value: data.deadlines.due30, tone: "" },
            { label: "No deadline set", value: data.deadlines.none, tone: "text-muted-foreground" },
          ].map((c) => (
            <div key={c.label} className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">{c.label}</p>
              <p className={`mt-1 text-2xl font-semibold tabular-nums ${c.tone}`}>{c.value}</p>
            </div>
          ))}
        </div>
        {data.deadlines.upcoming.length > 0 && (
          <ul className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {data.deadlines.upcoming.map((d) => (
              <li key={d.id}>
                <Link href={`/projects/${d.id}`} className="flex items-center gap-3 rounded-lg border p-3 transition-colors hover:border-primary/40 hover:bg-muted/40">
                  <AlarmClock className={`size-4 shrink-0 ${d.days < 0 ? "text-rose-500" : "text-muted-foreground"}`} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{d.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{d.code} · {d.managerName ?? "Unassigned"}</div>
                    <div className={`mt-1 text-xs font-medium ${d.days < 0 ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground"}`}>
                      {d.date.slice(8, 10)}-{d.date.slice(5, 7)}-{d.date.slice(0, 4)} · {d.days < 0 ? `overdue by ${-d.days} day${d.days === -1 ? "" : "s"}` : d.days === 0 ? "due today" : `in ${d.days} day${d.days === 1 ? "" : "s"}`}
                    </div>
                  </div>
                  <StatusBadge status={d.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title="Projects by status" subtitle="Click a slice to filter">
          <DonutChart data={data.byStatus} param="status" colors="status" />
        </ChartCard>
        <ChartCard title="Projects by location" subtitle="Top 10 locations · click a bar to filter">
          <HBarChart data={data.byLocation} param="loc" valueKey="label" />
        </ChartCard>
        <ChartCard title="Projects by project manager" subtitle="Click a bar to filter">
          <HBarChart data={data.byManager} param="pm" valueKey="key" />
        </ChartCard>
        <ChartCard title="Projects by category / discipline" subtitle="Click a slice to filter">
          <DonutChart data={data.byCategory} param="cat" />
        </ChartCard>
        <ChartCard title="Project start vs completion" subtitle="Planned duration, progress and actual completion" className="lg:col-span-2">
          <TimelineChart rows={data.timeline} />
        </ChartCard>
        <ChartCard title="Monthly project activity" subtitle="Last 12 months" className="lg:col-span-2">
          <ActivityLine data={data.monthly} />
        </ChartCard>
        <ChartCard title="Documents uploaded over time" subtitle="Uploads incl. new revisions, last 12 months">
          <UploadsBar data={data.docsOverTime} />
        </ChartCard>
      </div>

      <section id="attention" className="mt-6 scroll-mt-24 rounded-xl border bg-card p-4 shadow-card">
        <header className="mb-3 flex items-center gap-2">
          <AlertTriangle className="size-4 text-rose-500" />
          <h3 className="text-sm font-semibold">Projects requiring attention</h3>
          <span className="text-xs text-muted-foreground">on hold, overdue, or more than 25 points behind schedule</span>
        </header>
        {data.attention.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">Nothing needs attention for the current filters.</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {data.attention.map((a) => (
              <li key={a.id}>
                <Link href={`/projects/${a.id}`} className="flex items-center gap-3 rounded-lg border p-3 transition-colors hover:border-primary/40 hover:bg-muted/40">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{a.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{a.code} · {a.managerName ?? "Unassigned"}</div>
                    <div className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{a.reason} · {a.progress}% complete</div>
                  </div>
                  <StatusBadge status={a.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <h2 className="mt-8 mb-3 text-base font-semibold">Project overview</h2>
      <ProjectsTable items={table.items} total={table.total} page={table.page} pageSize={table.pageSize} canDelete={false} storageKey="overview-cols" />
    </>
  );
}
