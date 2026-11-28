"use client";
import { useState } from "react";
import Link from "next/link";
import { FolderKanban, Megaphone, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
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
import { formatDate, formatMoney } from "@/lib/format";
import {
  TENDER_REQUIREMENT_LABEL, TENDER_STATUSES, TENDER_STATUS_BADGE, TENDER_STATUS_LABEL, TENDER_WORK_TYPE_LABEL, meetingLabel,
} from "@/lib/tender-constants";
import { deleteTenderAction } from "@/actions/tenders";
import type { Tender } from "@/server/services/tenders";

const dash = (v?: string | null) => v || <span className="text-muted-foreground">—</span>;
const plain = "px-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground";

export function TendersTable({ items, total, page, pageSize, canManage }: { items: Tender[]; total: number; page: number; pageSize: number; canManage: boolean }) {
  const { update, params } = useUrlState();
  const [deleting, setDeleting] = useState<Tender | null>(null);
  const firstNo = (page - 1) * pageSize;

  return (
    <section className="rounded-xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
        <SearchInput placeholder="Search code, name, client, location, source…" className="w-full sm:w-80" />
        <NativeSelect className="w-48" aria-label="Filter by status" value={params.get("status") ?? ""} onChange={(e) => update({ status: e.target.value || null })}>
          <option value="">All statuses</option>
          {TENDER_STATUSES.map((s) => <option key={s} value={s}>{TENDER_STATUS_LABEL[s]}</option>)}
        </NativeSelect>
        {canManage && <Link href="/marketing/new" className="ml-auto"><Button><Plus /> New record</Button></Link>}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="No marketing / tender records"
          description={canManage ? "Add your first lead or tender, or change the search / status filter." : "Nothing matches the current search or filter."}
          action={canManage ? <Link href="/marketing/new"><Button><Plus /> New record</Button></Link> : undefined}
        />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-14 text-center whitespace-nowrap">Sl. No.</TableHead>
                <SortHead id="code" className="whitespace-nowrap">Project Code</SortHead>
                <SortHead id="name">Project Name</SortHead>
                <SortHead id="location">Location</SortHead>
                <SortHead id="client">Client</SortHead>
                <SortHead id="source" className="whitespace-nowrap">Source Person</SortHead>
                <SortHead id="type" className="whitespace-nowrap">Type of Work</SortHead>
                <SortHead id="requirement" className="whitespace-nowrap">Client Requirement</SortHead>
                <SortHead id="start" className="whitespace-nowrap">Start Date</SortHead>
                <th className={plain}>Meetings</th>
                <SortHead id="finalised" className="whitespace-nowrap">Finalised Date</SortHead>
                <SortHead id="status">Status</SortHead>
                <th className={plain}>Remarks</th>
                <th className={plain}>Action Needed</th>
                <SortHead id="cost" className="whitespace-nowrap">Exp. Project Cost</SortHead>
                {canManage && <th className="w-10" aria-label="Actions" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((t, i) => (
                <TableRow key={t.id}>
                  <TableCell className="text-center text-xs tabular-nums text-muted-foreground">{firstNo + i + 1}</TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">{t.code}</TableCell>
                  <TableCell className="min-w-48 font-medium">{t.name}{t.projectId && <Link href={`/projects/${t.projectId}`} className="ml-2 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 hover:underline dark:text-emerald-300">Project</Link>}</TableCell>
                  <TableCell className="whitespace-nowrap">{dash(t.location)}</TableCell>
                  <TableCell className="max-w-44 truncate text-muted-foreground" title={t.clientName ?? undefined}>{dash(t.clientName)}</TableCell>
                  <TableCell className="whitespace-nowrap">{dash(t.sourcePerson)}</TableCell>
                  <TableCell className="whitespace-nowrap">{t.workType === "other" ? `Others – ${t.workTypeOther ?? ""}` : TENDER_WORK_TYPE_LABEL[t.workType]}</TableCell>
                  <TableCell className="whitespace-nowrap">{t.clientRequirement === "other" ? `Others – ${t.clientRequirementOther ?? ""}` : TENDER_REQUIREMENT_LABEL[t.clientRequirement]}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(t.startDate)}</TableCell>
                  <TableCell className="min-w-44 text-xs">
                    <span className="font-medium tabular-nums">{t.meetingsCount}</span>
                    {t.meetingsCount > 0 && (
                      <ul className="mt-0.5 space-y-0.5 text-muted-foreground">
                        {t.meetingDates.map((d, k) => <li key={k}>{meetingLabel(k)}: {formatDate(d)}</li>)}
                      </ul>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(t.finalisedDate)}</TableCell>
                  <TableCell><span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TENDER_STATUS_BADGE[t.status]}`}>{TENDER_STATUS_LABEL[t.status]}</span></TableCell>
                  <TableCell className="min-w-48 max-w-64 whitespace-pre-wrap text-muted-foreground">{dash(t.remarks)}</TableCell>
                  <TableCell className="min-w-48 max-w-64 whitespace-pre-wrap">{dash(t.actionNeeded)}</TableCell>
                  <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">{formatMoney(t.expectedCost)}</TableCell>
                  {canManage && (
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${t.code}`} />}><MoreHorizontal /></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-40">
                          <DropdownMenuItem render={<Link href={`/marketing/${t.id}/edit`} />}><Pencil /> Edit</DropdownMenuItem>
                          {t.projectId && <DropdownMenuItem render={<Link href={`/projects/${t.projectId}`} />}><FolderKanban /> View project</DropdownMenuItem>}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(t)}><Trash2 /> Delete</DropdownMenuItem>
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
      <Pagination total={total} page={page} pageSize={pageSize} noun="records" />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete record?"
        description={<><b>{deleting?.code}</b> – {deleting?.name} will be permanently deleted.</>}
        successMessage="Record deleted"
        onConfirm={() => deleteTenderAction(deleting!.id)}
      />
    </section>
  );
}
