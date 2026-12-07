"use client";
import { Fragment, useState } from "react";
import Link from "next/link";
import { FolderKanban, Megaphone, ShieldCheck, MoreHorizontal, Pencil, PencilRuler, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { ApprovalDialog } from "@/components/marketing/approval-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { NativeSelect } from "@/components/common/native-select";
import { Pagination } from "@/components/common/pagination";
import { SearchInput } from "@/components/common/search-input";
import { SortHead } from "@/components/common/sort-head";
import { useUrlState } from "@/hooks/use-url-state";
import { formatDate, formatMoney } from "@/lib/format";
import {
  APPROVAL_BADGE, APPROVAL_LABEL, HOLDER_BADGE, HOLDER_LABEL, STAGE_STATUS_BADGE, STAGE_STATUS_LABEL, STAGE_TASK_LABEL, TENDER_REQUIREMENT_LABEL, TENDER_STATUSES, TENDER_STATUS_BADGE, TENDER_STATUS_LABEL, TENDER_WORK_TYPE_LABEL, contractValue, formatMargin, meetingDateHeading, quotationHeading,
} from "@/lib/tender-constants";
import { deleteTenderAction } from "@/actions/tenders";
import { handoffAction } from "@/actions/departments";
import type { StageSummary, Tender } from "@/server/services/tenders";

const dash = (v?: string | null) => v || <span className="text-muted-foreground">—</span>;
const plain = "px-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground";

/** Status of a department's latest action plus the tasks it has finished (DWG & PDF, Design, BOQ). */
function StageSummaryCell({ s }: { s: StageSummary }) {
  return (
    <div className="min-w-40 space-y-1">
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STAGE_STATUS_BADGE[s.status]}`}>{STAGE_STATUS_LABEL[s.status]}</span>
      {s.tasks.length > 0 && <p className="text-xs text-muted-foreground">{s.tasks.map((x) => STAGE_TASK_LABEL[x]).join(" · ")}</p>}
    </div>
  );
}

export function TendersTable({ items, total, page, pageSize, canManage, canApprove = false }: { items: Tender[]; total: number; page: number; pageSize: number; canManage: boolean; canApprove?: boolean }) {
  const { update, params } = useUrlState();
  const router = useRouter();
  async function sendTo(t: Tender, to: "design" | "production") {
    const r = await handoffAction(t.id, to);
    if (!r.ok) return toast.error(r.error);
    toast.success(`${t.code} sent to ${HOLDER_LABEL[to]}`);
    router.refresh();
  }
  const [deleting, setDeleting] = useState<Tender | null>(null);
  const [reviewing, setReviewing] = useState<Tender | null>(null);
  const hasMenu = canManage || canApprove;
  const firstNo = (page - 1) * pageSize;
  // one date + quotation column pair per meeting, up to the most meetings any listed record has
  const maxMeetings = items.reduce((m, t) => Math.max(m, t.meetingsCount), 0);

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
                <SortHead id="quotation" className="whitespace-nowrap">Quotation Ref No</SortHead>
                <SortHead id="type" className="whitespace-nowrap">Type of Work</SortHead>
                <SortHead id="requirement" className="whitespace-nowrap">Client Requirement</SortHead>
                <SortHead id="start" className="whitespace-nowrap">Start Date</SortHead>
                <th className={plain}>Meetings</th>
                {Array.from({ length: maxMeetings }, (_, k) => (
                  <Fragment key={k}>
                    <th className={plain}>{meetingDateHeading(k)}</th>
                    <th className={plain}>{quotationHeading(k)}</th>
                  </Fragment>
                ))}
                <SortHead id="finalised" className="whitespace-nowrap">Finalised Date</SortHead>
                <SortHead id="status">Status</SortHead>
                <SortHead id="holder" className="whitespace-nowrap">Current Dept</SortHead>
                <th className={plain}>Design Update</th>
                <th className={plain}>Production Update</th>
                <th className={plain}>Last Returned</th>
                <th className={plain}>Remarks</th>
                <th className={plain}>Action Needed</th>
                <SortHead id="cost" className="whitespace-nowrap">Exp. Project Cost</SortHead>
                <th className={plain}>Contract Value</th>
                <th className={plain}>Profit Margin</th>
                <th className={plain}>Mgmt Approval</th>
                {hasMenu && <th className="w-10" aria-label="Actions" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((t, i) => (
                <TableRow key={t.id}>
                  <TableCell className="text-center text-xs tabular-nums text-muted-foreground">{firstNo + i + 1}</TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">{t.code}</TableCell>
                  <TableCell className="min-w-48 font-medium">{t.projectId || canManage ? (
                    <Link href={t.projectId ? `/projects/${t.projectId}` : `/marketing/${t.id}/edit`} title={t.projectId ? "View project" : "Open record"} className="hover:text-primary hover:underline">{t.name}</Link>
                  ) : t.name}
                    {t.projectId && <span className="ml-2 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-300">Project</span>}</TableCell>
                  <TableCell className="whitespace-nowrap">{dash(t.location)}</TableCell>
                  <TableCell className="max-w-44 truncate text-muted-foreground" title={t.clientName ?? undefined}>{dash(t.clientName)}</TableCell>
                  <TableCell className="whitespace-nowrap">{dash(t.sourcePerson)}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs">{dash(t.quotationRefNo)}</TableCell>
                  <TableCell className="whitespace-nowrap">{t.workType === "other" ? `Others – ${t.workTypeOther ?? ""}` : TENDER_WORK_TYPE_LABEL[t.workType]}</TableCell>
                  <TableCell className="whitespace-nowrap">{t.clientRequirement === "other" ? `Others – ${t.clientRequirementOther ?? ""}` : TENDER_REQUIREMENT_LABEL[t.clientRequirement]}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(t.startDate)}</TableCell>
                  <TableCell className="text-center font-medium tabular-nums">{t.meetingsCount}</TableCell>
                  {Array.from({ length: maxMeetings }, (_, k) => (
                    <Fragment key={k}>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{k < t.meetingsCount ? formatDate(t.meetingDates[k]) : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{k < t.meetingsCount ? formatMoney(t.meetingAmounts[k] || null) : "—"}</TableCell>
                    </Fragment>
                  ))}
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(t.finalisedDate)}</TableCell>
                  <TableCell><span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TENDER_STATUS_BADGE[t.status]}`}>{TENDER_STATUS_LABEL[t.status]}</span></TableCell>
                  <TableCell><span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${HOLDER_BADGE[t.currentDepartment]}`}>{HOLDER_LABEL[t.currentDepartment]}</span></TableCell>
                  <TableCell><StageSummaryCell s={t.designUpdate} /></TableCell>
                  <TableCell>{t.productionUpdate ? <StageSummaryCell s={t.productionUpdate} /> : <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {t.returnedAt ? <>{formatDate(t.returnedAt)}<span className="block text-[11px]">from {t.returnedFrom ? HOLDER_LABEL[t.returnedFrom] : ""}</span></> : "—"}
                  </TableCell>
                  <TableCell className="min-w-48 max-w-64 whitespace-pre-wrap text-muted-foreground">{dash(t.remarks)}</TableCell>
                  <TableCell className="min-w-48 max-w-64 whitespace-pre-wrap">{dash(t.actionNeeded)}</TableCell>
                  <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">{formatMoney(t.expectedCost)}</TableCell>
                  {(() => {
                    const cv = contractValue(t.meetingAmounts, t.meetingsCount);
                    const m = t.profitMargin;
                    return (<>
                      <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">{formatMoney(cv)}</TableCell>
                      <TableCell className={`text-right font-medium whitespace-nowrap tabular-nums ${m !== null && Number(m) < 0 ? "text-destructive" : ""}`}>{formatMargin(m)}</TableCell>
                    </>);
                  })()}
                  <TableCell>
                    {t.approvalStatus ? (
                      <button type="button" onClick={() => setReviewing(t)} title="Open approval details" className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${APPROVAL_BADGE[t.approvalStatus]}`}>{APPROVAL_LABEL[t.approvalStatus]}</button>
                    ) : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  {hasMenu && (
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${t.code}`} />}><MoreHorizontal /></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          {t.approvalStatus && <DropdownMenuItem onClick={() => setReviewing(t)}><ShieldCheck /> {canApprove ? "Review approval" : "Approval details"}</DropdownMenuItem>}
                          {canManage && <DropdownMenuItem render={<Link href={`/marketing/${t.id}/edit`} />}><Pencil /> Edit</DropdownMenuItem>}
                          {canManage && t.projectId && <DropdownMenuItem render={<Link href={`/projects/${t.projectId}`} />}><FolderKanban /> View project</DropdownMenuItem>}
                          {canManage && t.currentDepartment !== "design" && <DropdownMenuItem onClick={() => void sendTo(t, "design")}><PencilRuler /> Send to Design</DropdownMenuItem>}
                          {canManage && <><DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(t)}><Trash2 /> Delete</DropdownMenuItem></>}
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

      <ApprovalDialog tender={reviewing} canDecide={canApprove} onClose={() => setReviewing(null)} />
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
