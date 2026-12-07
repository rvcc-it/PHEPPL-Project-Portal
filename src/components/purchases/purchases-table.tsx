"use client";
import { Fragment, useState } from "react";
import { MoreHorizontal, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/common/empty-state";
import { Pagination } from "@/components/common/pagination";
import { SearchInput } from "@/components/common/search-input";
import { SortHead } from "@/components/common/sort-head";
import { PurchasesPanel } from "@/components/purchases/purchases-panel";
import { formatDate, formatMoney } from "@/lib/format";
import { KIND_TEXT, PURCHASE_STATUS_BADGE, PURCHASE_STATUS_LABEL, purchaseHeading, type PurchaseKind } from "@/lib/purchases-constants";
import type { PurchaseProject } from "@/server/services/purchases";

const plain = "px-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground";

/** One row per Won project, one column per purchase (1st Purchase, 2nd Purchase, ...). */
export function PurchasesTable({ items, total, page, pageSize, canManage, kind = "purchase" }: { items: PurchaseProject[]; total: number; page: number; pageSize: number; canManage: boolean; kind?: PurchaseKind }) {
  const T = KIND_TEXT[kind];
  const [open, setOpen] = useState<PurchaseProject | null>(null);
  const firstNo = (page - 1) * pageSize;
  const maxPurchases = items.reduce((m, p) => Math.max(m, p.purchases.length), 1);

  return (
    <section className="rounded-xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
        <SearchInput placeholder="Search project code, name, client…" className="w-full sm:w-80" />
      </div>

      {items.length === 0 ? (
        <EmptyState icon={ShoppingCart} title="No Won projects" description={`${T.many} are recorded on Won projects. Projects appear here once a tender is marked Won.`} />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <th className="w-14 px-2 text-center text-xs font-medium whitespace-nowrap text-muted-foreground">Sl. No.</th>
                <SortHead id="code" className="whitespace-nowrap">Project Code</SortHead>
                <SortHead id="name">Project Name</SortHead>
                <SortHead id="client">Client</SortHead>
                {Array.from({ length: maxPurchases }, (_, k) => <th key={k} className={plain}>{purchaseHeading(k + 1, kind)}</th>)}
                <SortHead id="total" className="whitespace-nowrap">Total {T.many}</SortHead>
                <th className="w-24 px-2" aria-label="Manage" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((p, i) => (
                <TableRow key={p.id}>
                  <TableCell className="text-center text-xs tabular-nums text-muted-foreground">{firstNo + i + 1}</TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">{p.code}</TableCell>
                  <TableCell className="min-w-48 font-medium">{p.name}</TableCell>
                  <TableCell className="max-w-44 truncate text-muted-foreground" title={p.client}>{p.client}</TableCell>
                  {Array.from({ length: maxPurchases }, (_, k) => {
                    const x = p.purchases[k];
                    return (
                      <Fragment key={k}>
                        <TableCell>
                          {x ? (
                            <div className="w-44 space-y-1">
                              <span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${PURCHASE_STATUS_BADGE[x.status]}`}>{PURCHASE_STATUS_LABEL[x.status]}</span>
                              <p className="text-sm font-medium tabular-nums">{formatMoney(x.total)}</p>
                              <p className="truncate text-xs text-muted-foreground" title={x.description}>{x.description}</p>
                              <p className="text-[11px] text-muted-foreground">{[x.supplier, x.date ? formatDate(x.date) : null].filter(Boolean).join(" · ")}</p>
                            </div>
                          ) : <span className="text-muted-foreground">—</span>}
                        </TableCell>
                      </Fragment>
                    );
                  })}
                  <TableCell className="text-right font-semibold tabular-nums whitespace-nowrap">{formatMoney(p.total)}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <Button variant="outline" size="sm" onClick={() => setOpen(p)}>{canManage ? "Update" : "View"}</Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${p.code}`} />}><MoreHorizontal /></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuItem onClick={() => setOpen(p)}><ShoppingCart /> {canManage ? `Update ${T.many.toLowerCase()}` : `View ${T.many.toLowerCase()}`}</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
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
            <DialogTitle>{T.many} – {open?.code}</DialogTitle>
            <DialogDescription>{open?.name}</DialogDescription>
          </DialogHeader>
          {open && <PurchasesPanel projectId={open.id} kind={kind} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}
