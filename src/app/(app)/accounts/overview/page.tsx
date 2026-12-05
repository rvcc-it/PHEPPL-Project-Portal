import type { Metadata } from "next";
import { CalendarDays, CalendarRange, Receipt, TrendingUp, UsersRound, Wallet } from "lucide-react";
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
    ...(o.payroll !== null
      ? [{ label: "Monthly payroll", value: formatMoney(o.payroll), hint: `Total company cost this month: ${formatMoney(o.payroll + o.thisMonth)}`, icon: UsersRound } satisfies OverviewStat]
      : [{ label: "Entries this month", value: o.categories.filter((c) => c.amount > 0).length, hint: "Expense types with an amount", icon: TrendingUp } satisfies OverviewStat]),
  ];
  return (
    <>
      <PageHeader title="Accounts – Overview" description="Company expenses at a glance." />
      <ModuleOverview
        stats={stats}
        breakdowns={[
          { title: "This month by expense type", rows: o.categories.map((c) => ({ label: EXPENSE_CATEGORY_LABEL[c.key], value: c.amount, text: formatMoney(c.amount) })) },
          { title: "Last 6 months", rows: o.months.map((m) => ({ label: monthLabel(m.month), value: m.amount, text: formatMoney(m.amount) })) },
        ]}
        recent={{
          title: "Recent expense entries", href: "/accounts/expenses", empty: "No expenses recorded yet.",
          items: o.recent.map((e) => ({ href: "/accounts/expenses", title: `${EXPENSE_CATEGORY_LABEL[e.category]} – ${formatMoney(e.amount)}`, sub: `${monthLabel(e.month)}${e.description ? ` · ${e.description}` : ""}` })),
        }}
        links={[{ href: "/accounts/expenses", label: "Company Expenses", description: "Add and review monthly expenses", icon: Receipt }]}
      />
    </>
  );
}
