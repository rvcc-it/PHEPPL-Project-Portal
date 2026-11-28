import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { AssetForm } from "@/components/hr/asset-form";
import { requirePageUser } from "@/server/auth";
import { listStaffOptions } from "@/server/services/staff";
import { PERMS, hasPerm } from "@/lib/permissions";

export const metadata: Metadata = { title: "Add asset" };

export default async function NewAssetPage() {
  const user = await requirePageUser();
  if (!hasPerm(user, PERMS.hrManage)) return <ForbiddenNotice message="You do not have permission to add assets." />;
  const staff = await listStaffOptions(user);
  return (
    <>
      <PageHeader title="Add asset" description="The asset number (AST-001) is generated automatically when you save." />
      <AssetForm staff={staff} />
    </>
  );
}
