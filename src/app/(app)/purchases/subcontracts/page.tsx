import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { PurchasesTable } from "@/components/purchases/purchases-table";
import { requirePageUser } from "@/server/auth";
import { listPurchaseProjects } from "@/server/services/purchases";
import { PERMS, hasPerm } from "@/lib/permissions";
import { listParams, str, type SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Sub Contract Expenses" };

export default async function SubContractExpensesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePageUser();
  const canManage = hasPerm(user, PERMS.purchasesManage);
  if (!canManage && !hasPerm(user, PERMS.purchasesView)) return <ForbiddenNotice />;
  const sp = await searchParams;
  const data = await listPurchaseProjects(user, { q: str(sp.q), ...listParams(sp, "updated") }, "subcontract");
  return (
    <>
      <PageHeader title="Sub Contract Expenses" description="Won projects and their sub contracts – record the 1st sub contract, 2nd sub contract and so on for each project." />
      <PurchasesTable items={data.items} total={data.total} page={data.page} pageSize={data.pageSize} canManage={canManage} kind="subcontract" />
    </>
  );
}
