import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { StaffForm } from "@/components/hr/staff-form";
import { requirePageUser } from "@/server/auth";
import { PERMS, hasPerm } from "@/lib/permissions";

export const metadata: Metadata = { title: "Add employee" };

export default async function NewStaffPage() {
  const user = await requirePageUser();
  if (!hasPerm(user, PERMS.hrManage)) return <ForbiddenNotice message="You do not have permission to add employees." />;
  return (
    <>
      <PageHeader title="Add employee" description="The employee number (PHEPPL-001) is generated automatically when you save." />
      <StaffForm />
    </>
  );
}
