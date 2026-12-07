import type { Metadata } from "next";
import { ClipboardList, Clock, FolderKanban, ShoppingCart, Wallet } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { ModuleOverview } from "@/components/common/module-overview";
import { requirePageUser } from "@/server/auth";
import { getPurchasesOverview } from "@/server/services/purchases";
import { PERMS, hasPerm } from "@/lib/permissions";
import { formatMoney } from "@/lib/format";
import { PURCHASE_STATUS_BADGE, PURCHASE_STATUS_LABEL, purchaseHeading } from "@/lib/purchases-constants";

export const metadata: Metadata = { title: "Purchases – Overview" };

export default async function PurchasesOverviewPage() {
  const user = await requirePageUser();
  if (!hasPerm(user, PERMS.purchasesView) && !hasPerm(user, PERMS.purchasesManage)) return <ForbiddenNotice />;
  const o = await getPurchasesOverview(user);
  return (
    <>
      <PageHeader title="Purchases – Overview" description="Purchases on Won projects at a glance." />
      <ModuleOverview
        stats={[
          { label: "Won projects", value: o.wonProjects, hint: `${o.projectsWithPurchases} with purchases`, icon: FolderKanban },
          { label: "Purchases recorded", value: o.purchases, icon: ShoppingCart },
          { label: "Total purchase value", value: formatMoney(o.total), icon: Wallet },
          { label: "Sub contract value", value: formatMoney(o.subContractTotal), hint: `${o.subContracts} sub contracts`, icon: Wallet },
          { label: "Not yet delivered", value: o.open, hint: "Planned or ordered", icon: Clock, tone: o.open > 0 ? "warn" : "good" },
        ]}
        breakdowns={[
          { title: "Purchases by status", rows: o.byStatus.map((s) => ({ label: PURCHASE_STATUS_LABEL[s.status], value: s.n, badge: PURCHASE_STATUS_BADGE[s.status], text: `${s.n} · ${formatMoney(s.total)}` })) },
          { title: "Highest purchase spend by project", rows: o.top.length ? o.top.map((t) => ({ label: `${t.code} – ${t.name}`, value: t.total, text: formatMoney(t.total) })) : [{ label: "No purchases yet", value: 0, text: "—" }] },
        ]}
        recent={{
          title: "Recent purchase updates", href: "/purchases/updates", empty: "No purchases recorded yet.",
          items: o.recent.map((p) => ({
            href: "/purchases/updates", title: `${p.projectCode} – ${purchaseHeading(p.no)}: ${formatMoney(p.total)}`, sub: `${p.projectName} · ${p.description}`,
            badge: { label: PURCHASE_STATUS_LABEL[p.status], className: PURCHASE_STATUS_BADGE[p.status] },
          })),
        }}
        links={[{ href: "/purchases/updates", label: "Purchase Updates", description: "Record purchases on Won projects", icon: ClipboardList }]}
      />
    </>
  );
}
