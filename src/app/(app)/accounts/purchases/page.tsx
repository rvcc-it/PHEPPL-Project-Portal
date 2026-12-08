import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { PurchaseExpensesTable } from "@/components/accounts/purchase-expenses-table";
import { requirePageUser } from "@/server/auth";
import { listPurchaseExpenses } from "@/server/services/purchases";
import { PERMS, hasPerm } from "@/lib/permissions";
import { listParams, str, type SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Purchase & Sub Contract Expenses" };

export default async function PurchaseExpensesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePageUser();
  if (!hasPerm(user, PERMS.accountsView) && !hasPerm(user, PERMS.accountsManage)) return <ForbiddenNotice />;
  const sp = await searchParams;
  const data = await listPurchaseExpenses(user, { q: str(sp.q), ...listParams(sp, "spend") });
  return (
    <>
      <PageHeader title="Purchase & Sub Contract Expenses" description="What has been purchased and sub contracted for each Won project. Ordered, delivered and paid entries count as expenses; they are updated in the Purchases section." />
      <PurchaseExpensesTable items={data.items} total={data.total} page={data.page} pageSize={data.pageSize} spend={data.spend} paid={data.paid} />
    </>
  );
}
