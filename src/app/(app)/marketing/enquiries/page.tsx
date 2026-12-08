import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { EnquiriesTable } from "@/components/marketing/enquiries-table";
import { requirePageUser } from "@/server/auth";
import { listEnquiries } from "@/server/services/enquiries";
import { PERMS, hasPerm } from "@/lib/permissions";
import { listParams, str, type SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Tender Enquiries" };

export default async function TenderEnquiriesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePageUser();
  const canManage = hasPerm(user, PERMS.tenderManage);
  if (!canManage && !hasPerm(user, PERMS.tenderView)) return <ForbiddenNotice />;
  const sp = await searchParams;
  const data = await listEnquiries(user, { q: str(sp.q), ...listParams(sp, "code") });
  return (
    <>
      <PageHeader title="Tender Enquiries" description="Tender enquiries received, numbered PHEPPL-TEN-001, 002 … with the chance of winning each one." />
      <EnquiriesTable items={data.items} total={data.total} page={data.page} pageSize={data.pageSize} canManage={canManage} />
    </>
  );
}
