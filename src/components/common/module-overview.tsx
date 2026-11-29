import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

export type OverviewStat = { label: string; value: string | number; hint?: string; icon: LucideIcon; tone?: "default" | "good" | "warn" };
export type OverviewBreakdown = { title: string; rows: { label: string; value: number; badge?: string; text?: string }[] };
export type OverviewRecent = { title: string; href: string; empty: string; items: { href: string; title: string; sub: string; badge?: { label: string; className: string } }[] };
export type OverviewLink = { href: string; label: string; description: string; icon: LucideIcon };

const TONE = { default: "bg-primary/10 text-primary", good: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300", warn: "bg-amber-500/10 text-amber-600 dark:text-amber-300" };

/** Landing page of a sidebar module: key numbers, a breakdown, the latest records and shortcuts to its pages. */
export function ModuleOverview({ stats, breakdowns, recent, links }: { stats: OverviewStat[]; breakdowns: OverviewBreakdown[]; recent?: OverviewRecent; links: OverviewLink[] }) {
  return (
    <div className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border bg-card p-5 shadow-card">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">{s.label}</p>
              <span className={cn("grid size-9 place-items-center rounded-lg", TONE[s.tone ?? "default"])}><s.icon className="size-[18px]" /></span>
            </div>
            <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums">{s.value}</p>
            {s.hint && <p className="mt-0.5 text-xs text-muted-foreground">{s.hint}</p>}
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {breakdowns.map((b) => {
          const max = Math.max(1, ...b.rows.map((r) => r.value));
          return (
            <section key={b.title} className="rounded-xl border bg-card p-5 shadow-card">
              <h2 className="text-sm font-semibold">{b.title}</h2>
              <ul className="mt-4 space-y-3">
                {b.rows.map((r) => (
                  <li key={r.label}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <span className={cn("truncate", r.badge && `rounded-full px-2 py-0.5 text-xs font-medium ${r.badge}`)}>{r.label}</span>
                      <span className="font-medium tabular-nums">{r.text ?? r.value}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary/70" style={{ width: `${(r.value / max) * 100}%` }} /></div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {recent && (
          <section className="rounded-xl border bg-card p-5 shadow-card lg:col-span-1">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">{recent.title}</h2>
              <Link href={recent.href} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">View all <ArrowRight className="size-3" /></Link>
            </div>
            {recent.items.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">{recent.empty}</p>
            ) : (
              <ul className="mt-3 divide-y">
                {recent.items.map((i) => (
                  <li key={i.href + i.title}>
                    <Link href={i.href} className="flex items-center gap-3 py-2.5 hover:text-primary">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{i.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{i.sub}</span>
                      </span>
                      {i.badge && <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", i.badge.className)}>{i.badge.label}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {links.map((l) => (
          <Link key={l.href} href={l.href} className="group flex items-center gap-4 rounded-xl border bg-card p-4 shadow-card transition-colors hover:border-primary/40">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary"><l.icon className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{l.label}</span>
              <span className="block truncate text-xs text-muted-foreground">{l.description}</span>
            </span>
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </Link>
        ))}
      </div>
    </div>
  );
}
