"use client";
import { useState } from "react";
import { Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/common/empty-state";
import { Pagination } from "@/components/common/pagination";
import { SearchInput } from "@/components/common/search-input";
import { SortHead } from "@/components/common/sort-head";
import { BillsPanel } from "@/components/bills/bills-panel";
import { useUrlState } from "@/hooks/use-url-state";
import { formatDate, formatMoney } from "@/lib/format";
import { billHeading } from "@/lib/bills-schema";
import type { BillProject } from "@/server/services/bills";

const plain = "px-2 text-right text-xs font-medium whitespace-nowrap text-muted-foreground";
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

/** One row per Won project: project value, advance paid, Billing 1..n, total amt and balance. `readOnly` = Accounts view. */
export function BillsTable({ items, total, page, pageSize, month, canManage, readOnly = false }: { items: BillProject[]; total: number; page: number; pageSize: number; month: string; canManage: boolean; readOnly?: boolean }) {
  const [open, setOpen] = useState<BillProject | null>(null);
  const { update } = useUrlState();
  const firstNo = (page - 1) * pageSize;
  const maxBills = items.reduce((m, p) => Math.max(m, p.bills.length), 1);
  const edit = canManage && !readOnly;

  return (
    <section className="rounded-xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
        <SearchInput placeholder="Search project code, name, client…" className="w-full sm:w-80" />
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Month
          <Input type="month" className="w-44" value={month} onChange={(e) => update({ month: e.target.value || null })} aria-label="Filter by billing month" />
        </label>
        {month && <Button variant="ghost" size="sm" onClick={() => update({ month: null })}>Clear month</Button>}
      </div>

      {items.length === 0 ? (
        <EmptyState icon={Receipt} title={month ? "No billing in this month" : "No Won projects"} description={month ? "No project has an advance or billing dated in the selected month." : "Project bills are recorded on Won projects. Projects appear here once a tender is marked Won."} />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <th className="w-14 px-2 text-center text-xs font-medium whitespace-nowrap text-muted-foreground">Sl. No.</th>
                <SortHead id="code" className="whitespace-nowrap">Project Code</SortHead>
                <SortHead id="name">Project Name</SortHead>
                <SortHead id="client">Client</SortHead>
                <SortHead id="value" className="whitespace-nowrap">Project Value</SortHead>
                <SortHead id="advance" className="whitespace-nowrap">Advance Paid</SortHead>
                {Array.from({ length: maxBills }, (_, k) => <th key={k} className={plain}>{billHeading(k + 1)}</th>)}
                <SortHead id="total" className="whitespace-nowrap">Total Amt</SortHead>
                <SortHead id="balance" className="whitespace-nowrap">Balance</SortHead>
                {month && <th className={plain}>{monthName(month)}</th>}
                <th className="w-24 px-2" aria-label="Open" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((p, i) => (
                <TableRow key={p.id}>
                  <TableCell className="text-center text-xs tabular-nums text-muted-foreground">{firstNo + i + 1}</TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">{p.code}</TableCell>
                  <TableCell className="min-w-48 font-medium">{p.name}</TableCell>
                  <TableCell className="max-w-44 truncate text-muted-foreground" title={p.client}>{p.client}</TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">{p.value === null ? "—" : formatMoney(p.value)}</TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">
                    {p.advance ? <><span>{formatMoney(p.advance.amount)}</span>{p.advance.date && <p className="text-[11px] text-muted-foreground">{formatDate(p.advance.date)}</p>}</> : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  {Array.from({ length: maxBills }, (_, k) => {
                    const b = p.bills[k];
                    return (
                      <TableCell key={k} className="text-right tabular-nums whitespace-nowrap">
                        {b ? <><span>{formatMoney(b.amount)}</span>{b.date && <p className="text-[11px] text-muted-foreground">{formatDate(b.date)}</p>}</> : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                    );
                  })}
                  <TableCell className="text-right font-semibold tabular-nums whitespace-nowrap">{formatMoney(p.total)}</TableCell>
                  <TableCell className={`text-right tabular-nums whitespace-nowrap ${p.balance !== null && p.balance < 0 ? "text-destructive" : ""}`}>{p.balance === null ? "—" : formatMoney(p.balance)}</TableCell>
                  {month && <TableCell className="text-right font-medium tabular-nums whitespace-nowrap">{formatMoney(p.monthTotal)}</TableCell>}
                  <TableCell><Button variant="outline" size="sm" onClick={() => setOpen(p)}>{edit ? "Update" : "View"}</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Pagination total={total} page={page} pageSize={pageSize} noun="projects" />

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Project Bill – {open?.code}</DialogTitle>
            <DialogDescription>{open?.name}{open?.client ? ` · ${open.client}` : ""}</DialogDescription>
          </DialogHeader>
          {open && <BillsPanel projectId={open.id} readOnly={readOnly} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}
