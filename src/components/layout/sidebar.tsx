"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell, BarChart3, Boxes, ClipboardList, ClipboardPen, Handshake, Receipt, ShoppingCart, Wallet, ChevronDown, Factory, FileText, FolderKanban, LayoutDashboard, Megaphone, PanelLeftClose, PanelLeftOpen, PencilRuler, ScrollText, Settings, UserRound, Users, UsersRound,
} from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { cn } from "@/lib/utils";
import { activeChild, isActive, type NavIcon, type NavItem } from "@/components/layout/nav";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const ICONS: Record<NavIcon, typeof Bell> = {
  overview: LayoutDashboard, marketing: Megaphone, projects: FolderKanban, documents: FileText, reports: BarChart3,
  design: PencilRuler, production: Factory, audit: ScrollText, hr: UsersRound, staff: UserRound, assets: Boxes, accounts: Wallet, expenses: Receipt, purchases: ShoppingCart, purchaseupdates: ClipboardList, subcontracts: Handshake, bills: FileText, enquiries: ClipboardPen, purchaseexpenses: ShoppingCart, users: Users, notifications: Bell, settings: Settings,
};

const linkCls = (active: boolean, narrow: boolean, child = false) =>
  cn(
    "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
    child && "py-1.5 pl-3 text-[13px]",
    narrow && "justify-center px-0",
    active ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm" : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
  );

export function Sidebar({
  items, collapsed, onToggle, unread, onNavigate, mobile,
}: { items: NavItem[]; collapsed: boolean; onToggle?: () => void; unread: number; onNavigate?: () => void; mobile?: boolean }) {
  const pathname = usePathname();
  const narrow = collapsed && !mobile;
  // user's explicit open/close choice per group; otherwise a group is open while one of its pages is active
  const [toggled, setToggled] = useState<Record<string, boolean>>({});

  const withTip = (key: string, label: string, node: React.ReactElement) =>
    narrow ? (
      <Tooltip key={key}>
        <TooltipTrigger render={node} />
        <TooltipContent side="right">{label}</TooltipContent>
      </Tooltip>
    ) : (
      node
    );

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className={cn("flex h-16 shrink-0 items-center border-b border-sidebar-border", narrow ? "justify-center px-2" : "px-5")}>
        <Logo withText={!narrow} textClassName="text-white" />
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Main">
        {items.map((it) => {
          const Icon = ICONS[it.icon];
          const groupActive = (it.matches ?? [it.href]).some((m) => isActive(pathname, m));
          const currentChild = it.children ? activeChild(pathname, it.children) : null;

          if (it.children?.length) {
            const open = toggled[it.href] ?? groupActive;
            // collapsed rail: the group icon jumps to its first page (children are listed again when expanded)
            if (narrow) {
              const first = it.children[0].href;
              return withTip(it.href, it.label, (
                <Link key={it.href} href={first} onClick={onNavigate} aria-current={groupActive ? "page" : undefined} className={linkCls(groupActive, true)}>
                  {groupActive && <span className="absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-r bg-sidebar-primary" />}
                  <Icon className="size-[18px] shrink-0" />
                </Link>
              ));
            }
            return (
              <div key={it.href}>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={`nav-group-${it.icon}`}
                  onClick={() => setToggled((s) => ({ ...s, [it.href]: !open }))}
                  className={cn(linkCls(false, false), "w-full", groupActive && "text-sidebar-accent-foreground")}
                >
                  <Icon className="size-[18px] shrink-0" />
                  <span className="truncate">{it.label}</span>
                  <ChevronDown className={cn("ml-auto size-4 shrink-0 opacity-60 transition-transform", open && "rotate-180")} />
                </button>
                {open && (
                  <div id={`nav-group-${it.icon}`} className="mt-1 ml-[21px] space-y-0.5 border-l border-sidebar-border pl-2">
                    {it.children.map((c) => {
                      const CI = ICONS[c.icon];
                      const active = c.href === currentChild;
                      return (
                        <Link key={c.href} href={c.href} onClick={onNavigate} aria-current={active ? "page" : undefined} className={linkCls(active, false, true)}>
                          <CI className="size-4 shrink-0" />
                          <span className="truncate">{c.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          return withTip(it.href, it.label, (
            <Link key={it.href} href={it.href} onClick={onNavigate} aria-current={groupActive ? "page" : undefined} className={linkCls(groupActive, narrow)}>
              {groupActive && <span className="absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-r bg-sidebar-primary" />}
              <Icon className="size-[18px] shrink-0" />
              {!narrow && <span className="truncate">{it.label}</span>}
              {it.href === "/notifications" && unread > 0 && (
                <span className={cn("ml-auto rounded-full bg-sidebar-primary px-1.5 py-0.5 text-[10px] leading-none font-semibold text-sidebar-primary-foreground", narrow && "absolute top-1 right-2 ml-0")}>
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
          ));
        })}
      </nav>
      {!mobile && (
        <div className="border-t border-sidebar-border p-3">
          <button
            type="button"
            onClick={onToggle}
            className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground", narrow && "justify-center px-0")}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
            {!narrow && "Collapse"}
          </button>
        </div>
      )}
    </div>
  );
}
