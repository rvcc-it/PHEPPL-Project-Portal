import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { BillsTable } from "@/components/bills/bills-table";
import { requirePageUser } from "@/server/auth";
import { listBillProjects } from "@/server/services/bills";
import { PERMS, hasPerm } from "@/lib/permissions";
import { listParams, str, type SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Project Bills" };

export default async function AccountsBillsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePageUser();
  if (!hasPerm(user, PERMS.accountsView) && !hasPerm(user, PERMS.accountsManage)) return <ForbiddenNotice />;
  const sp = await searchParams;
  const data = await listBillProjects(user, { q: str(sp.q), month: str(sp.month), ...listParams(sp, "updated") });
  return (
    <>
      <PageHeader title="Project Bills" description="Advance paid and billings of every Won project (view only). They are updated in the Purchases section." />
      <BillsTable items={data.items} total={data.total} page={data.page} pageSize={data.pageSize} month={data.month} canManage={false} readOnly />
    </>
  );
}
