import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { StaffTable } from "@/components/hr/staff-table";
import { requirePageUser } from "@/server/auth";
import { listStaff } from "@/server/services/staff";
import { PERMS, hasPerm } from "@/lib/permissions";
import { listParams, str, type SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Staff Data" };

export default async function StaffPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePageUser();
  const canManage = hasPerm(user, PERMS.hrManage);
  if (!canManage && !hasPerm(user, PERMS.hrView)) return <ForbiddenNotice />;
  const sp = await searchParams;
  const data = await listStaff(user, { q: str(sp.q), status: str(sp.status), ...listParams(sp, "updated") });
  return (
    <>
      <PageHeader title="Staff Data" description="Employee records – contact details, joining date, date of birth and status." />
      <StaffTable items={data.items} total={data.total} page={data.page} pageSize={data.pageSize} canManage={canManage} />
    </>
  );
}
