import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { AssetForm } from "@/components/hr/asset-form";
import { requirePageUser } from "@/server/auth";
import { getAsset } from "@/server/services/assets";
import { listStaffOptions } from "@/server/services/staff";
import { NotFoundError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";

export const metadata: Metadata = { title: "Edit asset" };

export default async function EditAssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requirePageUser();
  if (!hasPerm(user, PERMS.hrManage)) return <ForbiddenNotice message="You do not have permission to edit assets." />;
  const asset = await getAsset(user, id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const staff = await listStaffOptions(user, asset.assignedTo);
  return (
    <>
      <PageHeader title={`Edit ${asset.assetNo}`} description={asset.name} />
      <AssetForm asset={asset} staff={staff} />
    </>
  );
}
