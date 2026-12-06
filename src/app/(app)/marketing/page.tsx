import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { TendersTable } from "@/components/marketing/tenders-table";
import { requirePageUser } from "@/server/auth";
import { listTenders } from "@/server/services/tenders";
import { PERMS, hasPerm } from "@/lib/permissions";
import { listParams, str, type SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Marketing & Tender" };

export default async function MarketingPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePageUser();
  const canManage = hasPerm(user, PERMS.tenderManage);
  if (!canManage && !hasPerm(user, PERMS.tenderView)) return <ForbiddenNotice />;
  const sp = await searchParams;
  const lp = listParams(sp, "updated");
  const data = await listTenders(user, { q: str(sp.q), status: str(sp.status), ...lp });
  return (
    <>
      <PageHeader title="Marketing & Tender" description="Track leads and tenders from first contact to the final decision." />
      <TendersTable items={data.items} total={data.total} page={data.page} pageSize={data.pageSize} canManage={canManage} canApprove={hasPerm(user, PERMS.tenderApprove)} />
    </>
  );
}
