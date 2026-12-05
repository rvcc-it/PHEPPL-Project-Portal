import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { ExpensesTable } from "@/components/accounts/expenses-table";
import { requirePageUser } from "@/server/auth";
import { listExpenses } from "@/server/services/expenses";
import { PERMS, hasPerm } from "@/lib/permissions";
import { listParams, str, type SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Company Expenses" };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePageUser();
  const canManage = hasPerm(user, PERMS.accountsManage);
  if (!canManage && !hasPerm(user, PERMS.accountsView)) return <ForbiddenNotice />;
  const sp = await searchParams;
  const data = await listExpenses(user, { q: str(sp.q), month: str(sp.month), category: str(sp.category), ...listParams(sp, "month") });
  return (
    <>
      <PageHeader title="Company Expenses" description="Monthly company expenses – overheads, rent, utilities and other costs." />
      <ExpensesTable items={data.items} total={data.total} sum={data.sum} page={data.page} pageSize={data.pageSize} canManage={canManage} />
    </>
  );
}
