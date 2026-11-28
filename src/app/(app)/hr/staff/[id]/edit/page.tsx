import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { StaffForm } from "@/components/hr/staff-form";
import { requirePageUser } from "@/server/auth";
import { getStaff } from "@/server/services/staff";
import { NotFoundError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";

export const metadata: Metadata = { title: "Edit employee" };

export default async function EditStaffPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requirePageUser();
  if (!hasPerm(user, PERMS.hrManage)) return <ForbiddenNotice message="You do not have permission to edit employees." />;
  const staff = await getStaff(user, id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  return (
    <>
      <PageHeader title={`Edit ${staff.empNo}`} description={staff.fullName} />
      <StaffForm staff={staff} />
    </>
  );
}
