import Link from "next/link";
import { BadgeDollarSign, Hourglass, Percent, Users, Boxes, PencilRuler, Factory, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/format";
import { TENDER_STATUS_BADGE, TENDER_STATUS_LABEL } from "@/lib/tender-constants";
import type { getExecutiveSummary } from "@/server/services/overviews";

type Summary = Awaited<ReturnType<typeof getExecutiveSummary>>;

/** Business snapshot for management: money won and still in play, how the pipeline is spread, and where the work sits. */
export function ExecutiveSummary({ s }: { s: Summary }) {
  const t = s.tender;
  if (!t && !s.hr) return null;
  const maxValue = Math.max(1, ...(t?.stages.map((x) => x.value) ?? [0]));
  const cards = t
    ? [
        { label: "Awarded projects value", value: formatMoney(t.awarded), sub: `${t.won} won record${t.won === 1 ? "" : "s"}`, icon: BadgeDollarSign, tone: "text-emerald-600 bg-emerald-500/10 dark:text-emerald-300", href: "/marketing/overview" },
        { label: "Open pipeline value", value: formatMoney(t.pipeline), sub: `${t.open} open lead${t.open === 1 ? "" : "s"} & tenders`, icon: Hourglass, tone: "text-sky-600 bg-sky-500/10 dark:text-sky-300", href: "/marketing" },
        { label: "Win rate", value: t.winRate === null ? "—" : `${t.winRate}%`, sub: t.won + t.lost ? `${t.won} won · ${t.lost} lost` : "No decided records yet", icon: Percent, tone: "text-violet-600 bg-violet-500/10 dark:text-violet-300", href: "/marketing/overview" },
        { label: "Won (became projects)", value: String(t.won), sub: `Lost value ${formatMoney(t.lostValue)}`, icon: Trophy, tone: "text-amber-600 bg-amber-500/10 dark:text-amber-300", href: "/projects" },
      ]
    : [];
  return (
    <section aria-label="Business snapshot" className="mb-6">
      <h2 className="mb-3 text-base font-semibold">Business snapshot</h2>
      {cards.length > 0 && (
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map((c) => (
            <Link key={c.label} href={c.href} className="rounded-xl border bg-card p-4 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">{c.label}</span>
                <span className={cn("flex size-8 items-center justify-center rounded-lg", c.tone)}><c.icon className="size-4" /></span>
              </div>
              <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">{c.value}</div>
              <div className="mt-1 text-xs text-muted-foreground">{c.sub}</div>
            </Link>
          ))}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {t && (
          <div className="rounded-xl border bg-card p-4 shadow-card lg:col-span-2">
            <h3 className="text-sm font-semibold">Pipeline by stage</h3>
            <p className="text-xs text-muted-foreground">Number of records and their expected project cost</p>
            <ul className="mt-4 space-y-3">
              {t.stages.map((x) => (
                <li key={x.status}>
                  <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", TENDER_STATUS_BADGE[x.status])}>{TENDER_STATUS_LABEL[x.status]}</span>
                    <span className="tabular-nums"><b className="font-medium">{x.n}</b> <span className="text-muted-foreground">· {formatMoney(x.value)}</span></span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary/70" style={{ width: `${(x.value / maxValue) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className={cn("grid content-start gap-3", !t && "lg:col-span-3 sm:grid-cols-2")}>
          {t && (
            <>
              <Mini href="/design" icon={PencilRuler} label="Design Department" value={t.designOpen} sub="open records" />
              <Mini href="/production" icon={Factory} label="Production Department" value={t.productionOpen} sub="open records" />
            </>
          )}
          {s.hr && (
            <>
              <Mini href="/hr/staff" icon={Users} label="Active staff" value={s.hr.staff} sub="on the payroll list" />
              <Mini href="/hr/assets" icon={Boxes} label="Company assets" value={s.hr.assets} sub={`${s.hr.assigned} assigned to staff`} />
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function Mini({ href, icon: Icon, label, value, sub }: { href: string; icon: typeof Users; label: string; value: number; sub: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-xl border bg-card p-3 shadow-card transition-colors hover:border-primary/40">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Icon className="size-[18px]" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-muted-foreground">{label}</span>
        <span className="block truncate text-sm"><b className="text-base font-semibold tabular-nums">{value}</b> <span className="text-xs text-muted-foreground">{sub}</span></span>
      </span>
    </Link>
  );
}
