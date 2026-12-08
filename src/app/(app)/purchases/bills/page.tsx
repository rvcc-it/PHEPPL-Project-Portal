import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { BillsTable } from "@/components/bills/bills-table";
import { requirePageUser } from "@/server/auth";
import { listBillProjects } from "@/server/services/bills";
import { PERMS, hasPerm } from "@/lib/permissions";
import { listParams, str, type SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Project Bill" };

export default async function ProjectBillPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePageUser();
  const canManage = hasPerm(user, PERMS.purchasesManage);
  if (!canManage && !hasPerm(user, PERMS.purchasesView)) return <ForbiddenNotice />;
  const sp = await searchParams;
  const data = await listBillProjects(user, { q: str(sp.q), month: str(sp.month), ...listParams(sp, "updated") });
  return (
    <>
      <PageHeader title="Project Bill" description="Won projects with their value and client. Record the advance paid and Billing 1, 2, 3 … – the total amt and balance update automatically. Filter by month to see what was billed in it." />
      <BillsTable items={data.items} total={data.total} page={data.page} pageSize={data.pageSize} month={data.month} canManage={canManage} />
    </>
  );
}
