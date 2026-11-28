import { PERMS, hasPerm, type PermissionHolder } from "@/lib/permissions";

export type NavIcon = "overview" | "marketing" | "design" | "production" | "audit" | "projects" | "documents" | "reports" | "hr" | "staff" | "assets" | "users" | "notifications" | "settings";
export type NavChild = { href: string; label: string; icon: NavIcon };
export type NavItem = { href: string; label: string; icon: NavIcon; show: boolean; children?: NavChild[] };

export function buildNav(user: PermissionHolder): NavItem[] {
  const all: NavItem[] = [
    { href: "/", label: "Overview", icon: "overview", show: true },
    { href: "/marketing", label: "Marketing & Tender", icon: "marketing", show: hasPerm(user, PERMS.tenderView) || hasPerm(user, PERMS.tenderManage) },
    { href: "/design", label: "Design Department", icon: "design", show: hasPerm(user, PERMS.designView) },
    { href: "/production", label: "Production Department", icon: "production", show: hasPerm(user, PERMS.productionView) },
    { href: "/projects", label: "Projects", icon: "projects", show: true },
    { href: "/documents", label: "Project Documents", icon: "documents", show: true },
    { href: "/reports", label: "Project Reports", icon: "reports", show: hasPerm(user, PERMS.reportView) },
    {
      href: "/hr", label: "HR", icon: "hr", show: hasPerm(user, PERMS.hrView) || hasPerm(user, PERMS.hrManage),
      children: [
        { href: "/hr/staff", label: "Staff Data", icon: "staff" },
        { href: "/hr/assets", label: "Assets", icon: "assets" },
      ],
    },
    { href: "/users", label: "Users & Access", icon: "users", show: hasPerm(user, PERMS.userView) || hasPerm(user, PERMS.userManage) },
    { href: "/audit", label: "Audit Log", icon: "audit", show: hasPerm(user, PERMS.auditView) },
    { href: "/notifications", label: "Notifications", icon: "notifications", show: true },
    { href: "/settings", label: "Settings", icon: "settings", show: true },
  ];
  return all.filter((n) => n.show);
}

export const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));
