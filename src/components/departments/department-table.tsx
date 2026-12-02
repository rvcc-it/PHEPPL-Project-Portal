"use client";
import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { handoffAction, setStageAction } from "@/actions/departments";
import Link from "next/link";
import { CornerUpLeft, Factory, MoreHorizontal, Paperclip, Pencil, PencilRuler } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/common/empty-state";
import { NativeSelect } from "@/components/common/native-select";
import { Pagination } from "@/components/common/pagination";
import { SearchInput } from "@/components/common/search-input";
import { SortHead } from "@/components/common/sort-head";
import { FilesDialog } from "@/components/departments/files-dialog";
import { useUrlState } from "@/hooks/use-url-state";
import { formatDate } from "@/lib/format";
import {
  HOLDER_BADGE, HOLDER_LABEL, STAGE_STATUSES, STAGE_STATUS_BADGE, STAGE_STATUS_LABEL, TENDER_STATUSES, TENDER_STATUS_BADGE, TENDER_STATUS_LABEL,
  TENDER_WORK_TYPE_LABEL, stageCount, stageHeading, type Department, type StageStatus,
} from "@/lib/tender-constants";
import type { DeptRecord } from "@/server/services/departments";

const dash = (v?: string | null) => v || <span className="text-muted-foreground">—</span>;
const plain = "px-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground";

/** One approval stage of one record: status + remarks. Editable only for the department that currently holds the record. */
function StageCell({ record, stageNo, dept, editable }: { record: DeptRecord; stageNo: number; dept: Department; editable: boolean }) {
  const router = useRouter();
  const stage = record.stages.find((s) => s.stageNo === stageNo);
  const [remarks, setRemarks] = useState(stage?.remarks ?? "");
  const [busy, setBusy] = useState(false);
  if (!stage) return <span className="text-muted-foreground">—</span>;
  const date = record.meetingDates[stageNo - 1];

  async function save(status: StageStatus, text: string) {
    if (status === stage!.status && text.trim() === (stage!.remarks ?? "")) return;
    setBusy(true);
    const r = await setStageAction(record.id, dept, stageNo, status, text);
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success("Approval updated");
    router.refresh();
  }

  if (!editable)
    return (
      <div className="min-w-40 space-y-1">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STAGE_STATUS_BADGE[stage.status]}`}>{STAGE_STATUS_LABEL[stage.status]}</span>
        {stage.remarks && <p className="max-w-56 whitespace-pre-wrap text-xs text-muted-foreground">{stage.remarks}</p>}
        {date && <p className="text-[11px] text-muted-foreground">Meeting {formatDate(date)}</p>}
      </div>
    );
  return (
    <div className="min-w-44 space-y-1">
      <select
        aria-label={`${stageHeading(dept, stageNo - 1)} of ${record.code}`}
        value={stage.status}
        disabled={busy}
        onChange={(e) => void save(e.target.value as StageStatus, remarks)}
        className={`h-7 cursor-pointer rounded-full border-0 px-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${STAGE_STATUS_BADGE[stage.status]}`}
      >
        {STAGE_STATUSES.map((s) => <option key={s} value={s} className="bg-background text-foreground">{STAGE_STATUS_LABEL[s]}</option>)}
      </select>
      <input
        aria-label={`Remarks for ${stageHeading(dept, stageNo - 1)} of ${record.code}`}
        placeholder="Remarks…"
        maxLength={1000}
        value={remarks}
        disabled={busy}
        onChange={(e) => setRemarks(e.target.value)}
        onBlur={() => void save(stage.status, remarks)}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="h-7 w-full rounded-md border bg-transparent px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      {date && <p className="text-[11px] text-muted-foreground">Meeting {formatDate(date)}</p>}
    </div>
  );
}

export function DepartmentTable({ items, total, page, pageSize, noun, canManage, canEditTender, dept }: { items: DeptRecord[]; total: number; page: number; pageSize: number; noun: string; canManage: boolean; canEditTender: boolean; dept: Department }) {
  const { update, params } = useUrlState();
  const router = useRouter();
  const [filesFor, setFilesFor] = useState<string | null>(null);
  const [returning, setReturning] = useState<string | null>(null);
  const firstNo = (page - 1) * pageSize;
  // one approval column per meeting, up to the most any listed record has (at least one)
  const maxStages = items.reduce((m, r) => Math.max(m, stageCount(r.meetingsCount)), 1);

  async function giveBack(r: DeptRecord) {
    setReturning(r.id);
    const res = await handoffAction(r.id, "marketing");
    setReturning(null);
    if (!res.ok) return toast.error(res.error);
    toast.success(`${r.code} returned to Marketing & Tender`);
    router.refresh();
  }

  async function sendOn(r: DeptRecord) {
    setReturning(r.id);
    const res = await handoffAction(r.id, "production");
    setReturning(null);
    if (!res.ok) return toast.error(res.error);
    toast.success(`${r.code} sent to Production`);
    router.refresh();
  }

  return (
    <section className="rounded-xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
        <SearchInput placeholder="Search project id, name, source person…" className="w-full sm:w-80" />
        <NativeSelect className="w-48" aria-label="Filter by status" value={params.get("status") ?? ""} onChange={(e) => update({ status: e.target.value || null })}>
          <option value="">All statuses</option>
          {TENDER_STATUSES.map((s) => <option key={s} value={s}>{TENDER_STATUS_LABEL[s]}</option>)}
        </NativeSelect>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={PencilRuler}
          title={`No ${noun} yet`}
          description={dept === "design" ? "Every new Marketing & Tender record appears here for approval." : "Records appear here after Marketing & Tender sends them to Production."}
        />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <th className="w-14 px-2 text-center text-xs font-medium whitespace-nowrap text-muted-foreground">Sl. No.</th>
                <SortHead id="code" className="whitespace-nowrap">Project ID</SortHead>
                <SortHead id="name">Project Name</SortHead>
                <SortHead id="source" className="whitespace-nowrap">Project Source Person</SortHead>
                <SortHead id="type" className="whitespace-nowrap">Type of Work</SortHead>
                <SortHead id="holder" className="whitespace-nowrap">Current Dept</SortHead>
                <SortHead id="meetings" className="whitespace-nowrap">Meetings</SortHead>
                {Array.from({ length: maxStages }, (_, k) => <th key={k} className={plain}>{stageHeading(dept, k)}</th>)}
                <SortHead id="status">Tender Status</SortHead>
                <SortHead id="files" className="whitespace-nowrap">Files</SortHead>
                <th className="w-12 px-2" aria-label="Actions" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((r, i) => {
                const mine = r.currentDepartment === dept;
                const n = stageCount(r.meetingsCount);
                return (
                  <TableRow key={r.id}>
                    <TableCell className="text-center text-xs tabular-nums text-muted-foreground">{firstNo + i + 1}</TableCell>
                    <TableCell className="font-mono text-xs whitespace-nowrap">{r.code}</TableCell>
                    <TableCell className="min-w-48 font-medium">{r.name}</TableCell>
                    <TableCell className="whitespace-nowrap">{dash(r.sourcePerson)}</TableCell>
                    <TableCell className="whitespace-nowrap">{r.workType === "other" ? `Others – ${r.workTypeOther ?? ""}` : TENDER_WORK_TYPE_LABEL[r.workType]}</TableCell>
                    <TableCell><span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${HOLDER_BADGE[r.currentDepartment]}`}>{HOLDER_LABEL[r.currentDepartment]}</span></TableCell>
                    <TableCell className="text-center font-medium tabular-nums">{r.meetingsCount}</TableCell>
                    {Array.from({ length: maxStages }, (_, k) => (
                      <Fragment key={k}>
                        <TableCell>{k < n ? <StageCell record={r} stageNo={k + 1} dept={dept} editable={canManage} /> : <span className="text-muted-foreground">—</span>}</TableCell>
                      </Fragment>
                    ))}
                    <TableCell><span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TENDER_STATUS_BADGE[r.status]}`}>{TENDER_STATUS_LABEL[r.status]}</span></TableCell>
                    <TableCell>
                      <Button variant="outline" size="sm" onClick={() => setFilesFor(r.id)} aria-label={`Files for ${r.code}`}>
                        <Paperclip /> {r.fileCount} {r.fileCount === 1 ? "file" : "files"}
                      </Button>
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${r.code}`} />}><MoreHorizontal /></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          {canEditTender && <DropdownMenuItem render={<Link href={`/marketing/${r.id}/edit`} />}><Pencil /> Edit</DropdownMenuItem>}
                          <DropdownMenuItem onClick={() => setFilesFor(r.id)}><Paperclip /> Files</DropdownMenuItem>
                          {canManage && mine && (
                            <DropdownMenuItem disabled={returning === r.id} onClick={() => void giveBack(r)}><CornerUpLeft /> Return to Marketing</DropdownMenuItem>
                          )}
                          {canManage && mine && dept === "design" && r.status === "won" && (
                            <DropdownMenuItem disabled={returning === r.id} onClick={() => void sendOn(r)}><Factory /> Send to Production</DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <Pagination total={total} page={page} pageSize={pageSize} noun="records" />
      <FilesDialog tenderId={filesFor} dept={dept} onClose={() => setFilesFor(null)} />
    </section>
  );
}
