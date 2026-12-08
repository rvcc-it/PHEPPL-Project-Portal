import { PERMS, hasPerm, hasProjectAccess, type PermissionHolder } from "@/lib/permissions";

export type NavIcon = "overview" | "marketing" | "design" | "production" | "audit" | "projects" | "documents" | "reports" | "hr" | "staff" | "assets" | "accounts" | "expenses" | "purchases" | "purchaseupdates" | "enquiries" | "subcontracts" | "bills" | "purchaseexpenses" | "users" | "notifications" | "settings";
export type NavChild = { href: string; label: string; icon: NavIcon };
/** `matches`: every path prefix that belongs to this group (defaults to `href`); used to keep the group open/highlighted. */
export type NavItem = { href: string; label: string; icon: NavIcon; show: boolean; children?: NavChild[]; matches?: string[] };

export function buildNav(user: PermissionHolder): NavItem[] {
  const all: NavItem[] = [
    { href: "/", label: "Overview", icon: "overview", show: hasProjectAccess(user) },
    {
      href: "/marketing/overview", label: "Marketing & Tender", icon: "marketing", matches: ["/marketing"],
      show: hasPerm(user, PERMS.tenderView) || hasPerm(user, PERMS.tenderManage),
      children: [
        { href: "/marketing/overview", label: "Overview", icon: "overview" },
        { href: "/marketing/enquiries", label: "Tender Enquiries", icon: "enquiries" },
        { href: "/marketing", label: "Marketing & Tender", icon: "marketing" },
      ],
    },
    {
      href: "/design/overview", label: "Design Department", icon: "design", matches: ["/design"],
      show: hasPerm(user, PERMS.designView) || hasPerm(user, PERMS.designManage),
      children: [
        { href: "/design/overview", label: "Overview", icon: "overview" },
        { href: "/design", label: "Design Projects", icon: "design" },
      ],
    },
    {
      href: "/production/overview", label: "Production Department", icon: "production", matches: ["/production"],
      show: hasPerm(user, PERMS.productionView) || hasPerm(user, PERMS.productionManage),
      children: [
        { href: "/production/overview", label: "Overview", icon: "overview" },
        { href: "/production", label: "Production Projects", icon: "production" },
      ],
    },
    {
      href: "/projects/overview", label: "Projects", icon: "projects", matches: ["/projects", "/documents", "/reports"], show: hasProjectAccess(user),
      children: [
        { href: "/projects/overview", label: "Overview", icon: "overview" },
        { href: "/projects", label: "Projects", icon: "projects" },
        { href: "/documents", label: "Project Documents", icon: "documents" },
        ...(hasPerm(user, PERMS.reportView) ? [{ href: "/reports", label: "Project Reports", icon: "reports" as const }] : []),
      ],
    },
    {
      href: "/hr/overview", label: "HR", icon: "hr", matches: ["/hr"], show: hasPerm(user, PERMS.hrView) || hasPerm(user, PERMS.hrManage),
      children: [
        { href: "/hr/overview", label: "Overview", icon: "overview" },
        { href: "/hr/staff", label: "Staff Data", icon: "staff" },
        { href: "/hr/assets", label: "Assets", icon: "assets" },
      ],
    },
    {
      href: "/purchases/overview", label: "Purchases", icon: "purchases", matches: ["/purchases"], show: hasPerm(user, PERMS.purchasesView) || hasPerm(user, PERMS.purchasesManage),
      children: [
        { href: "/purchases/overview", label: "Overview", icon: "overview" },
        { href: "/purchases/updates", label: "Purchase Updates", icon: "purchaseupdates" },
        { href: "/purchases/subcontracts", label: "Sub Contract Expenses", icon: "subcontracts" },
        { href: "/purchases/bills", label: "Project Bill", icon: "bills" },
      ],
    },
    {
      href: "/accounts/overview", label: "Accounts", icon: "accounts", matches: ["/accounts"], show: hasPerm(user, PERMS.accountsView) || hasPerm(user, PERMS.accountsManage),
      children: [
        { href: "/accounts/overview", label: "Overview", icon: "overview" },
        { href: "/accounts/expenses", label: "Company Expenses", icon: "expenses" },
        { href: "/accounts/purchases", label: "Purchase & Sub Contract Expenses", icon: "purchaseexpenses" },
        { href: "/accounts/bills", label: "Project Bills", icon: "bills" },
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

/** The one child of a group that is current: the child with the longest matching path (so "/hr/staff" beats "/hr"). */
export function activeChild(pathname: string, children: NavChild[]): string | null {
  let best: string | null = null;
  for (const c of children) if (isActive(pathname, c.href) && (!best || c.href.length > best.length)) best = c.href;
  return best;
}
