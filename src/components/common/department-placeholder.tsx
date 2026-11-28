import type { LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { EmptyState } from "@/components/common/empty-state";
import { requirePageUser } from "@/server/auth";
import { hasPerm, type PermissionCode } from "@/lib/permissions";

/** Shell for a department page: access check, header and a ready-to-fill content area. */
export async function DepartmentPage({ title, description, icon, perm }: { title: string; description: string; icon: LucideIcon; perm: PermissionCode }) {
  const user = await requirePageUser();
  if (!hasPerm(user, perm)) return <ForbiddenNotice />;
  return (
    <>
      <PageHeader title={title} description={description} />
      <section className="rounded-xl border bg-card shadow-card">
        <EmptyState icon={icon} title={`${title} is ready to be set up`} description="The page, menu entry and access control are in place. What this department tracks here is still to be defined." />
      </section>
    </>
  );
}
