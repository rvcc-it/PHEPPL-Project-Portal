"use client";
import { useState } from "react";
import { ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/common/empty-state";
import { Pagination } from "@/components/common/pagination";
import { SearchInput } from "@/components/common/search-input";
import { SortHead } from "@/components/common/sort-head";
import { PurchasesPanel } from "@/components/purchases/purchases-panel";
import { formatMoney } from "@/lib/format";
import type { PurchaseExpenseProject } from "@/server/services/purchases";

/** Purchase expenses of the Won projects, one row per project (read only for Accounts). */
export function PurchaseExpensesTable({ items, total, page, pageSize, spend, paid }: { items: PurchaseExpenseProject[]; total: number; page: number; pageSize: number; spend: number; paid: number }) {
  const [open, setOpen] = useState<PurchaseExpenseProject | null>(null);
  const firstNo = (page - 1) * pageSize;

  return (
    <section className="rounded-xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
        <SearchInput placeholder="Search project code, name, client…" className="w-full sm:w-80" />
      </div>
      {items.length === 0 ? (
        <EmptyState icon={ShoppingCart} title="No purchase or sub contract expenses yet" description="Purchases and sub contracts recorded on Won projects in the Purchases section appear here, project by project." />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <th className="w-14 px-2 text-center text-xs font-medium whitespace-nowrap text-muted-foreground">Sl. No.</th>
                <SortHead id="code" className="whitespace-nowrap">Project Code</SortHead>
                <SortHead id="name">Project Name</SortHead>
                <SortHead id="client">Client</SortHead>
                <th className="px-2 text-right text-xs font-medium whitespace-nowrap text-muted-foreground">Purchases</th>
                <th className="px-2 text-right text-xs font-medium whitespace-nowrap text-muted-foreground">Sub Contracts</th>
                <SortHead id="spend" className="whitespace-nowrap">Total Expenses</SortHead>
                <SortHead id="paid" className="whitespace-nowrap">Paid</SortHead>
                <SortHead id="due" className="whitespace-nowrap">To Be Paid</SortHead>
                <th className="px-2 text-right text-xs font-medium whitespace-nowrap text-muted-foreground">Planned (not ordered)</th>
                <th className="w-20 px-2" aria-label="Details" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((p, i) => (
                <TableRow key={p.id}>
                  <TableCell className="text-center text-xs tabular-nums text-muted-foreground">{firstNo + i + 1}</TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">{p.code}</TableCell>
                  <TableCell className="min-w-48 font-medium">{p.name}</TableCell>
                  <TableCell className="max-w-44 truncate text-muted-foreground" title={p.client}>{p.client}</TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">{formatMoney(p.purchases)}</TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">{formatMoney(p.subContracts)}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums whitespace-nowrap">{formatMoney(p.spend)}</TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">{formatMoney(p.paid)}</TableCell>
                  <TableCell className={`text-right tabular-nums whitespace-nowrap ${p.due > 0 ? "font-medium text-amber-600 dark:text-amber-300" : "text-muted-foreground"}`}>{formatMoney(p.due)}</TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap text-muted-foreground">{p.planned > 0 ? formatMoney(p.planned) : "—"}</TableCell>
                  <TableCell><Button variant="outline" size="sm" onClick={() => setOpen(p)}>Details</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-sm">
        <span className="text-muted-foreground">All matching projects: paid {formatMoney(paid)} · to be paid {formatMoney(spend - paid)}</span>
        <span className="text-base font-semibold tabular-nums">{formatMoney(spend)}</span>
      </div>
      <Pagination total={total} page={page} pageSize={pageSize} noun="projects" />

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Purchases & Sub Contracts – {open?.code}</DialogTitle>
            <DialogDescription>{open?.name}</DialogDescription>
          </DialogHeader>
          {open && (
            <div className="grid gap-6">
              <div><h3 className="mb-2 text-sm font-semibold">Purchases</h3><PurchasesPanel projectId={open.id} mode="accounts" /></div>
              <div><h3 className="mb-2 text-sm font-semibold">Sub Contracts</h3><PurchasesPanel projectId={open.id} kind="subcontract" mode="accounts" /></div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
