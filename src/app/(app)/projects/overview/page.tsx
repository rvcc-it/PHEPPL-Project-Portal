import type { Metadata } from "next";
import { AlarmClock, BarChart3, CalendarClock, FileText, FolderKanban, Gauge, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { ModuleOverview } from "@/components/common/module-overview";
import { requirePageUser } from "@/server/auth";
import { getProjectsOverview } from "@/server/services/overviews";
import { PERMS, hasPerm } from "@/lib/permissions";
import { STATUS_BADGE, STATUS_LABEL, type ProjectStatus } from "@/lib/constants";

export const metadata: Metadata = { title: "Projects – Overview" };

export default async function ProjectsOverviewPage() {
  const user = await requirePageUser();
  const o = await getProjectsOverview(user);
  const n = (s: string) => o.byStatus.find((x) => x.key === s)?.n ?? 0;
  const links = [
    { href: "/projects", label: "Projects", description: "Won projects with all details", icon: FolderKanban },
    { href: "/documents", label: "Project Documents", description: "Drawings, contracts and revisions", icon: FileText },
  ];
  if (hasPerm(user, PERMS.reportView)) links.push({ href: "/reports", label: "Project Reports", description: "Reports and exports", icon: BarChart3 });
  return (
    <>
      <PageHeader title="Projects – Overview" description="Projects created from won Marketing & Tender records." />
      <ModuleOverview
        stats={[
          { label: "Projects", value: o.total, icon: FolderKanban },
          { label: "In progress", value: n("active"), hint: `${n("planning")} in planning`, icon: TrendingUp, tone: "good" },
          { label: "Average progress", value: `${o.avgProgress}%`, icon: Gauge },
          { label: "Documents", value: o.documents, icon: FileText },
          { label: "Overdue", value: o.deadlines.overdue, hint: "Open projects past their deadline", icon: AlarmClock, tone: o.deadlines.overdue > 0 ? "warn" : "default" },
          { label: "Due in 7 days", value: o.deadlines.due7, hint: "Deadline within a week", icon: CalendarClock, tone: o.deadlines.due7 > 0 ? "warn" : "default" },
          { label: "Due in 30 days", value: o.deadlines.due30, hint: `${o.deadlines.none} open without a deadline`, icon: CalendarClock },
        ]}
        breakdowns={[{ title: "Deadlines (open projects)", rows: [{ label: "Overdue", value: o.deadlines.overdue }, { label: "Due in 7 days", value: o.deadlines.due7 }, { label: "Due in 30 days", value: o.deadlines.due30 }, { label: "No deadline set", value: o.deadlines.none }] }, { title: "Projects by status", rows: o.byStatus.map((s) => ({ label: STATUS_LABEL[s.key as ProjectStatus], value: s.n, badge: STATUS_BADGE[s.key as ProjectStatus] })) }]}
        recent={{
          title: "Recently updated", href: "/projects", empty: "No won projects yet. Mark a Marketing & Tender record as Won to create one.",
          items: o.recent.map((p) => ({
            href: `/projects/${p.id}`, title: `${p.code} – ${p.name}`, sub: `${p.progress}% complete`,
            badge: { label: STATUS_LABEL[p.status as ProjectStatus] ?? p.status, className: STATUS_BADGE[p.status as ProjectStatus] ?? "bg-muted text-muted-foreground" },
          })),
        }}
        links={links}
      />
    </>
  );
}
