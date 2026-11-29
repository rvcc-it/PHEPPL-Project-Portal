import type { Metadata } from "next";
import { Boxes, Link2, UserRound, UsersRound } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { ModuleOverview } from "@/components/common/module-overview";
import { requirePageUser } from "@/server/auth";
import { getHrOverview } from "@/server/services/overviews";
import { PERMS, hasPerm } from "@/lib/permissions";
import { formatDate } from "@/lib/format";
import {
  ASSET_CATEGORY_LABEL, ASSET_STATUS_BADGE, ASSET_STATUS_LABEL, STAFF_STATUS_BADGE, STAFF_STATUS_LABEL,
  type AssetCategory, type AssetStatus, type StaffStatus,
} from "@/lib/hr-constants";

export const metadata: Metadata = { title: "HR – Overview" };

export default async function HrOverviewPage() {
  const user = await requirePageUser();
  if (!hasPerm(user, PERMS.hrView) && !hasPerm(user, PERMS.hrManage)) return <ForbiddenNotice />;
  const o = await getHrOverview(user);
  const active = o.staff.find((s) => s.key === "active")?.n ?? 0;
  return (
    <>
      <PageHeader title="HR – Overview" description="Employees and company assets at a glance." />
      <ModuleOverview
        stats={[
          { label: "Employees", value: o.staffTotal, icon: UsersRound },
          { label: "Active employees", value: active, icon: UserRound, tone: "good" },
          { label: "Assets", value: o.assetTotal, icon: Boxes },
          { label: "Assets assigned", value: o.assigned, hint: `${Math.max(0, o.assetTotal - o.assigned)} not assigned`, icon: Link2 },
        ]}
        breakdowns={[
          { title: "Employees by status", rows: o.staff.map((s) => ({ label: STAFF_STATUS_LABEL[s.key as StaffStatus], value: s.n, badge: STAFF_STATUS_BADGE[s.key as StaffStatus] })) },
          { title: "Assets by category", rows: o.categories.map((c) => ({ label: ASSET_CATEGORY_LABEL[c.key as AssetCategory], value: c.n })) },
          { title: "Assets by status", rows: o.assets.map((a) => ({ label: ASSET_STATUS_LABEL[a.key as AssetStatus], value: a.n, badge: ASSET_STATUS_BADGE[a.key as AssetStatus] })) },
        ]}
        recent={{
          title: "Recently added staff", href: "/hr/staff", empty: "No employees yet.",
          items: o.recentStaff.map((s) => ({ href: "/hr/staff", title: `${s.empNo} – ${s.name}`, sub: `${s.department ?? "No department"} · Joined ${formatDate(s.joiningDate)}` })),
        }}
        links={[
          { href: "/hr/staff", label: "Staff Data", description: "Employee records", icon: UserRound },
          { href: "/hr/assets", label: "Assets", description: "Vehicles, IT and other assets", icon: Boxes },
        ]}
      />
    </>
  );
}
