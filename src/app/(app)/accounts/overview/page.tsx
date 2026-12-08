import type { Metadata } from "next";
import { CalendarDays, FileText, CalendarRange, Receipt, ShoppingCart, TrendingUp, UsersRound, Wallet } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { ModuleOverview, type OverviewStat } from "@/components/common/module-overview";
import { requirePageUser } from "@/server/auth";
import { getAccountsOverview } from "@/server/services/expenses";
import { PERMS, hasPerm } from "@/lib/permissions";
import { formatMoney } from "@/lib/format";
import { EXPENSE_CATEGORY_LABEL, monthLabel } from "@/lib/accounts-constants";

export const metadata: Metadata = { title: "Accounts – Overview" };

export default async function AccountsOverviewPage() {
  const user = await requirePageUser();
  if (!hasPerm(user, PERMS.accountsView) && !hasPerm(user, PERMS.accountsManage)) return <ForbiddenNotice />;
  const o = await getAccountsOverview(user);
  const change = o.lastMonth > 0 ? ((o.thisMonth - o.lastMonth) / o.lastMonth) * 100 : null;
  const stats: OverviewStat[] = [
    {
      label: "This month's expenses", value: formatMoney(o.thisMonth), icon: Wallet,
      hint: change === null ? "No expenses last month" : `${change >= 0 ? "+" : ""}${change.toFixed(1)}% vs last month`, tone: change !== null && change > 0 ? "warn" : "default",
    },
    { label: "Last month's expenses", value: formatMoney(o.lastMonth), icon: CalendarDays },
    { label: "Year to date", value: formatMoney(o.ytd), hint: "Expenses entered since January", icon: CalendarRange },
    { label: "Purchase & sub contract expenses (this month)", value: formatMoney(o.purchases.month), hint: `All ${formatMoney(o.purchases.spend)} (sub contracts ${formatMoney(o.purchases.sub)}) · to be paid ${formatMoney(o.purchases.due)}`, icon: ShoppingCart },
    { label: "Project bills – total billed", value: formatMoney(o.bills.total), hint: `Advance ${formatMoney(o.bills.advance)} · this month ${formatMoney(o.bills.month)} · balance ${formatMoney(Math.max(o.bills.value - o.bills.total, 0))}`, icon: FileText },
    ...(o.payroll !== null
      ? [{ label: "Monthly payroll", value: formatMoney(o.payroll), hint: `Total company cost this month: ${formatMoney(o.payroll + o.thisMonth + o.purchases.month)}`, icon: UsersRound } satisfies OverviewStat]
      : [{ label: "Entries this month", value: o.categories.filter((c) => c.amount > 0).length, hint: "Expense types with an amount", icon: TrendingUp } satisfies OverviewStat]),
  ];
  return (
    <>
      <PageHeader title="Accounts – Overview" description="Company expenses and purchase expenses at a glance." />
      <ModuleOverview
        stats={stats}
        breakdowns={[
          { title: "This month by expense type", rows: o.categories.map((c) => ({ label: EXPENSE_CATEGORY_LABEL[c.key], value: c.amount, text: formatMoney(c.amount) })) },
          { title: "Purchase & sub contract expenses by project (top 5)", rows: o.purchases.top.length ? o.purchases.top.map((t) => ({ label: `${t.code} – ${t.name}`, value: t.spend, text: formatMoney(t.spend) })) : [{ label: "No purchases yet", value: 0, text: "—" }] },
          { title: "Project bills by project (top 5)", rows: o.bills.top.length ? o.bills.top.map((t) => ({ label: `${t.code} – ${t.name}`, value: t.total, text: formatMoney(t.total) })) : [{ label: "No bills yet", value: 0, text: "—" }] },
          { title: "Last 6 months", rows: o.months.map((m) => ({ label: monthLabel(m.month), value: m.amount, text: formatMoney(m.amount) })) },
        ]}
        recent={{
          title: "Recent expense entries", href: "/accounts/expenses", empty: "No expenses recorded yet.",
          items: o.recent.map((e) => ({ href: "/accounts/expenses", title: `${EXPENSE_CATEGORY_LABEL[e.category]} – ${formatMoney(e.amount)}`, sub: `${monthLabel(e.month)}${e.description ? ` · ${e.description}` : ""}` })),
        }}
        links={[
          { href: "/accounts/expenses", label: "Company Expenses", description: "Add and review monthly expenses", icon: Receipt },
          { href: "/accounts/purchases", label: "Purchase & Sub Contract Expenses", description: "Purchases and sub contracts on Won projects, project by project", icon: ShoppingCart },
          { href: "/accounts/bills", label: "Project Bills", description: "Project value, advance paid and billings of Won projects (view only)", icon: FileText },
        ]}
      />
    </>
  );
}
