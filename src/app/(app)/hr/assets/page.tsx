import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { AssetsTable } from "@/components/hr/assets-table";
import { requirePageUser } from "@/server/auth";
import { listAssets } from "@/server/services/assets";
import { PERMS, hasPerm } from "@/lib/permissions";
import { listParams, str, type SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Assets" };

export default async function AssetsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePageUser();
  const canManage = hasPerm(user, PERMS.hrManage);
  if (!canManage && !hasPerm(user, PERMS.hrView)) return <ForbiddenNotice />;
  const sp = await searchParams;
  const data = await listAssets(user, { q: str(sp.q), status: str(sp.status), category: str(sp.category), ...listParams(sp, "updated") });
  return (
    <>
      <PageHeader title="Assets" description="Vehicles, IT equipment and other company assets, and who they are assigned to." />
      <AssetsTable items={data.items} total={data.total} page={data.page} pageSize={data.pageSize} canManage={canManage} />
    </>
  );
}
