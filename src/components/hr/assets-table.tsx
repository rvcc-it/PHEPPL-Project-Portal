"use client";
import { useState } from "react";
import Link from "next/link";
import { Boxes, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { NativeSelect } from "@/components/common/native-select";
import { Pagination } from "@/components/common/pagination";
import { SearchInput } from "@/components/common/search-input";
import { SortHead } from "@/components/common/sort-head";
import { useUrlState } from "@/hooks/use-url-state";
import { formatDate } from "@/lib/format";
import { ASSET_CATEGORIES, ASSET_CATEGORY_LABEL, ASSET_STATUSES, ASSET_STATUS_BADGE, ASSET_STATUS_LABEL } from "@/lib/hr-constants";
import { deleteAssetAction } from "@/actions/hr";
import type { Asset } from "@/server/services/assets";

const dash = (v?: string | null) => v || <span className="text-muted-foreground">—</span>;

export function AssetsTable({ items, total, page, pageSize, canManage }: { items: Asset[]; total: number; page: number; pageSize: number; canManage: boolean }) {
  const { update, params } = useUrlState();
  const [deleting, setDeleting] = useState<Asset | null>(null);
  const firstNo = (page - 1) * pageSize;

  return (
    <section className="rounded-xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
        <SearchInput placeholder="Search asset no., name, plate / serial, employee…" className="w-full sm:w-80" />
        <NativeSelect className="w-44" aria-label="Filter by category" value={params.get("category") ?? ""} onChange={(e) => update({ category: e.target.value || null })}>
          <option value="">All categories</option>
          {ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{ASSET_CATEGORY_LABEL[c]}</option>)}
        </NativeSelect>
        <NativeSelect className="w-48" aria-label="Filter by status" value={params.get("status") ?? ""} onChange={(e) => update({ status: e.target.value || null })}>
          <option value="">All statuses</option>
          {ASSET_STATUSES.map((s) => <option key={s} value={s}>{ASSET_STATUS_LABEL[s]}</option>)}
        </NativeSelect>
        {canManage && <Link href="/hr/assets/new" className="ml-auto"><Button><Plus /> Add asset</Button></Link>}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="No assets found"
          description={canManage ? "Add your first vehicle, IT or other asset, or change the filters." : "Nothing matches the current search or filters."}
          action={canManage ? <Link href="/hr/assets/new"><Button><Plus /> Add asset</Button></Link> : undefined}
        />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-14 text-center whitespace-nowrap">Sl. No.</TableHead>
                <SortHead id="assetno" className="whitespace-nowrap">Asset No.</SortHead>
                <SortHead id="category">Category</SortHead>
                <SortHead id="name">Asset Name</SortHead>
                <SortHead id="identifier" className="whitespace-nowrap">Plate / Serial No.</SortHead>
                <SortHead id="assigned" className="whitespace-nowrap">Assigned To</SortHead>
                <SortHead id="date" className="whitespace-nowrap">Assigned Date</SortHead>
                <SortHead id="status">Status</SortHead>
                <TableHead>Remarks</TableHead>
                {canManage && <th className="w-10" aria-label="Actions" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((a, i) => (
                <TableRow key={a.id}>
                  <TableCell className="text-center text-xs tabular-nums text-muted-foreground">{firstNo + i + 1}</TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">{a.assetNo}</TableCell>
                  <TableCell className="whitespace-nowrap">{a.category === "other" ? `Others – ${a.categoryOther ?? ""}` : ASSET_CATEGORY_LABEL[a.category]}</TableCell>
                  <TableCell className="min-w-44 font-medium">{a.name}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs">{dash(a.identifier)}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {a.assignedToName ? <>{a.assignedToName} <span className="font-mono text-[11px] text-muted-foreground">{a.assignedToEmpNo}</span></> : <span className="text-muted-foreground">Unassigned</span>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(a.assignedDate)}</TableCell>
                  <TableCell><span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${ASSET_STATUS_BADGE[a.status]}`}>{ASSET_STATUS_LABEL[a.status]}</span></TableCell>
                  <TableCell className="min-w-48 max-w-64 whitespace-pre-wrap text-muted-foreground">{dash(a.remarks)}</TableCell>
                  {canManage && (
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${a.assetNo}`} />}><MoreHorizontal /></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-40">
                          <DropdownMenuItem render={<Link href={`/hr/assets/${a.id}/edit`} />}><Pencil /> Edit</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(a)}><Trash2 /> Delete</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Pagination total={total} page={page} pageSize={pageSize} noun="assets" />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete asset?"
        description={<><b>{deleting?.assetNo}</b> – {deleting?.name} will be permanently deleted. Consider setting the status to Retired instead to keep the history.</>}
        successMessage="Asset deleted"
        onConfirm={() => deleteAssetAction(deleting!.id)}
      />
    </section>
  );
}
