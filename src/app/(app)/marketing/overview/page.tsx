import type { Metadata } from "next";
import { Activity, BadgeDollarSign, CalendarPlus, ClipboardList, Gauge, ThumbsUp, Factory, Hourglass, Megaphone, Percent, PencilRuler, Trophy, Wallet, XCircle } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { ModuleOverview } from "@/components/common/module-overview";
import { requirePageUser } from "@/server/auth";
import { canViewDepartment, getRecordOverview } from "@/server/services/departments";
import { getEnquiriesOverview } from "@/server/services/enquiries";
import { formatMoney } from "@/lib/format";
import { PERMS, hasPerm } from "@/lib/permissions";
import { TENDER_STATUS_BADGE, TENDER_STATUS_LABEL, TENDER_WORK_TYPE_LABEL, rateTone } from "@/lib/tender-constants";

export const metadata: Metadata = { title: "Marketing & Tender – Overview" };

export default async function MarketingOverviewPage() {
  const user = await requirePageUser();
  const canManage = hasPerm(user, PERMS.tenderManage);
  if (!canManage && !hasPerm(user, PERMS.tenderView)) return <ForbiddenNotice />;
  const [o, q] = await Promise.all([getRecordOverview(user), getEnquiriesOverview(user)]);
  const n = (s: string) => o.byStatus.find((x) => x.status === s)?.n ?? 0;
  const open = o.total - n("won") - n("lost");
  const v = (s: string) => o.valueByStatus[o.byStatus.findIndex((x) => x.status === s)] ?? 0;
  const awarded = v("won");
  const pipeline = o.totalCost - awarded - v("lost");
  const decided = n("won") + n("lost");
  const winRate = decided ? `${Math.round((n("won") / decided) * 100)}%` : "—";
  const links = [{ href: "/marketing", label: "Marketing & Tender", description: "All leads and tenders", icon: Megaphone }];
  if (canViewDepartment(user, "design")) links.push({ href: "/design", label: "Design Projects", description: "Records handled by the Design Department", icon: PencilRuler });
  if (canViewDepartment(user, "production")) links.push({ href: "/production", label: "Production Projects", description: "Records handled by the Production Department", icon: Factory });
  return (
    <>
      <PageHeader title="Marketing & Tender – Overview" description="Where every lead and tender stands, from first contact to the final decision." />
      <ModuleOverview
        stats={[
          { label: "Total records", value: o.total, icon: Megaphone },
          { label: "Open leads", value: open, hint: "Not yet won or lost", icon: Activity },
          { label: "Won", value: n("won"), hint: "Projects created from these", icon: Trophy, tone: "good" },
          { label: "Awarded projects value", value: formatMoney(awarded), hint: `Exp. project cost of ${n("won")} won record${n("won") === 1 ? "" : "s"}`, icon: BadgeDollarSign, tone: "good" },
          { label: "Open pipeline value", value: formatMoney(pipeline), hint: "Leads and tenders still being pursued", icon: Hourglass },
          { label: "Lost value", value: formatMoney(v("lost")), hint: `${n("lost")} lost record${n("lost") === 1 ? "" : "s"}`, icon: XCircle, tone: "warn" },
          { label: "Win rate", value: winRate, hint: decided ? `${n("won")} won of ${decided} decided` : "No decided records yet", icon: Percent },
          { label: "Total expected value", value: formatMoney(o.totalCost), hint: "Sum of Exp. project cost, all records", icon: Wallet },
        ]}
        breakdowns={[
          { title: "Records by status", rows: o.byStatus.map((s) => ({ label: TENDER_STATUS_LABEL[s.status], value: s.n, badge: TENDER_STATUS_BADGE[s.status] })) },
          { title: "Value by status", rows: o.byStatus.map((s, i) => ({ label: TENDER_STATUS_LABEL[s.status], value: o.valueByStatus[i], text: formatMoney(o.valueByStatus[i]), badge: TENDER_STATUS_BADGE[s.status] })) },
        ]}
        recent={{
          title: "Recently updated", href: "/marketing", empty: "No records yet.",
          items: o.recent.map((r) => ({
            href: canManage ? `/marketing/${r.id}/edit` : "/marketing", title: `${r.code} – ${r.name}`,
            sub: r.workType === "other" ? `Others – ${r.workTypeOther ?? ""}` : TENDER_WORK_TYPE_LABEL[r.workType],
            badge: { label: TENDER_STATUS_LABEL[r.status], className: TENDER_STATUS_BADGE[r.status] },
          })),
        }}
        links={links}
      />

      <div className="mt-8 mb-4">
        <h2 className="text-lg font-semibold tracking-tight">Tender Enquiries</h2>
        <p className="text-sm text-muted-foreground">Enquiries received (PHEPPL-TEN-…) and how likely each one is to be won.</p>
      </div>
      <ModuleOverview
        stats={[
          { label: "Tender enquiries", value: q.total, hint: `${q.thisMonth} added this month`, icon: ClipboardList },
          { label: "Average prediction rate", value: q.avgRate === null ? "—" : `${Math.round(q.avgRate)}%`, hint: q.unrated ? `${q.unrated} without a rate` : "Chance of winning, all enquiries", icon: Gauge },
          { label: "High chance (70%+)", value: q.high, hint: "Most likely to be won", icon: ThumbsUp, tone: "good" },
          { label: "Total approved budget", value: formatMoney(q.budget), hint: `${q.withBudget} of ${q.total} enquiries have a budget · high chance ${formatMoney(q.budgetHigh)}`, icon: Wallet },
          { label: "Added this month", value: q.thisMonth, icon: CalendarPlus },
        ]}
        breakdowns={[
          { title: "Enquiries by chance of winning", rows: [{ label: "High (70% +)", value: q.high, badge: rateTone(100) }, { label: "Medium (40 – 69%)", value: q.medium, badge: rateTone(50) }, { label: "Low (below 40%)", value: q.low, badge: rateTone(0) }, { label: "No rate yet", value: q.unrated }] },
          { title: "Enquiries by type of work", rows: q.byType.map((t) => ({ label: t.label, value: t.n })) },
        ]}
        recent={{
          title: "Latest enquiries", href: "/marketing/enquiries", empty: "No tender enquiries yet.",
          items: q.recent.map((e) => ({
            href: "/marketing/enquiries", title: `${e.code} – ${e.name}`, sub: [e.clientName, e.location].filter(Boolean).join(" · ") || "—",
            ...(e.predictionRate !== null ? { badge: { label: `${Number(e.predictionRate)}%`, className: rateTone(Number(e.predictionRate)) } } : {}),
          })),
        }}
        links={[{ href: "/marketing/enquiries", label: "Tender Enquiries", description: "Add and review tender enquiries", icon: ClipboardList }]}
      />
    </>
  );
}
