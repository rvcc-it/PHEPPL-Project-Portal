import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { AuditTable } from "@/components/audit/audit-table";
import { requirePageUser } from "@/server/auth";
import { listActivity } from "@/server/services/activity-log";
import { listAllActiveUsers } from "@/server/services/users";
import { PERMS, hasPerm } from "@/lib/permissions";
import { listParams, str, type SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Audit Log" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePageUser();
  if (!hasPerm(user, PERMS.auditView)) return <ForbiddenNotice message="You do not have permission to view the audit log." />;
  const sp = await searchParams;
  const { page, pageSize } = listParams(sp, "created");
  const [data, users] = await Promise.all([
    listActivity(user, { action: str(sp.module) || undefined, userId: str(sp.user) || undefined, page, pageSize: pageSize === 10 ? 25 : pageSize }),
    listAllActiveUsers(user),
  ]);
  return (
    <>
      <PageHeader title="Audit Log" description="Who did what and when, across every module. Entries cannot be edited or deleted." />
      <AuditTable items={data.items} total={data.total} page={data.page} pageSize={data.pageSize} users={users.map((u) => ({ id: u.id, name: u.name }))} />
    </>
  );
}
