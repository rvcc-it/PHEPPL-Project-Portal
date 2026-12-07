import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { PurchasesTable } from "@/components/purchases/purchases-table";
import { requirePageUser } from "@/server/auth";
import { listPurchaseProjects } from "@/server/services/purchases";
import { PERMS, hasPerm } from "@/lib/permissions";
import { listParams, str, type SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Purchase Updates" };

export default async function PurchaseUpdatesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePageUser();
  const canManage = hasPerm(user, PERMS.purchasesManage);
  if (!canManage && !hasPerm(user, PERMS.purchasesView)) return <ForbiddenNotice />;
  const sp = await searchParams;
  const data = await listPurchaseProjects(user, { q: str(sp.q), ...listParams(sp, "updated") });
  return (
    <>
      <PageHeader title="Purchase Updates" description="Won projects and their purchases – record the 1st purchase, 2nd purchase and so on for each project." />
      <PurchasesTable items={data.items} total={data.total} page={data.page} pageSize={data.pageSize} canManage={canManage} />
    </>
  );
}
