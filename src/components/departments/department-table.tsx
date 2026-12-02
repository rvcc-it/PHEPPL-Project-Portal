"use client";
import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { handoffAction, setStageAction } from "@/actions/departments";
import { CornerUpLeft, Factory, Link2, MoreHorizontal, Pencil, PencilRuler } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/common/empty-state";
import { NativeSelect } from "@/components/common/native-select";
import { Pagination } from "@/components/common/pagination";
import { SearchInput } from "@/components/common/search-input";
import { SortHead } from "@/components/common/sort-head";
import { LinksDialog } from "@/components/departments/links-dialog";
import { useUrlState } from "@/hooks/use-url-state";
import { formatDate } from "@/lib/format";
import {
  HOLDER_BADGE, HOLDER_LABEL, STAGE_PROGRESS, STAGE_STATUSES, STAGE_STATUS_BADGE, STAGE_STATUS_LABEL, STAGE_TASKS, STAGE_TASK_LABEL, TENDER_STATUSES, TENDER_STATUS_BADGE, TENDER_STATUS_LABEL,
  TENDER_WORK_TYPE_LABEL, stageCount, stageHeading, type Department, type StageStatus, type StageTask,
} from "@/lib/tender-constants";
import type { DeptRecord } from "@/server/services/departments";

const dash = (v?: string | null) => v || <span className="text-muted-foreground">—</span>;
const plain = "px-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground";

/** One action stage of one record: status, tasks done (multi-select) and remarks. */
function StageCell({ record, stageNo, dept, editable }: { record: DeptRecord; stageNo: number; dept: Department; editable: boolean }) {
  const router = useRouter();
  const stage = record.stages.find((s) => s.stageNo === stageNo);
  const [busy, setBusy] = useState(false);
  if (!stage) return <span className="text-muted-foreground">—</span>;
  const date = record.meetingDates[stageNo - 1];

  async function save(status: StageStatus, tasks: StageTask[]) {
    if (status === stage!.status && tasks.join() === stage!.tasks.join()) return;
    setBusy(true);
    const r = await setStageAction(record.id, dept, stageNo, status, stage!.remarks ?? "", tasks, status === "submitted" ? 100 : stage!.progress);
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success("Action updated");
    router.refresh();
  }
  const toggle = (t: StageTask) => void save(stage.status, STAGE_TASKS.filter((x) => (x === t ? !stage.tasks.includes(t) : stage.tasks.includes(x))));

  if (!editable)
    return (
      <div className="w-56 space-y-1">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STAGE_STATUS_BADGE[stage.status]}`}>{STAGE_STATUS_LABEL[stage.status]}</span>
        {stage.tasks.length > 0 && <p className="text-xs">{stage.tasks.map((t) => STAGE_TASK_LABEL[t]).join(" · ")}</p>}
        {stage.remarks && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{stage.remarks}</p>}
        {date && <p className="text-[11px] text-muted-foreground">Meeting {formatDate(date)}</p>}
      </div>
    );
  return (
    <div className="w-56 space-y-1.5">
      <select
        aria-label={`${stageHeading(dept, stageNo - 1)} status of ${record.code}`}
        value={stage.status}
        disabled={busy}
        onChange={(e) => void save(e.target.value as StageStatus, stage.tasks)}
        className={`block h-7 w-full cursor-pointer rounded-full border-0 px-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${STAGE_STATUS_BADGE[stage.status]}`}
      >
        {STAGE_STATUSES.map((s) => <option key={s} value={s} className="bg-background text-foreground">{STAGE_STATUS_LABEL[s]}</option>)}
      </select>
      <fieldset className="flex flex-wrap gap-x-3 gap-y-1" disabled={busy} aria-label={`Tasks done for ${stageHeading(dept, stageNo - 1)} of ${record.code}`}>
        {STAGE_TASKS.map((t) => (
          <label key={t} className="flex cursor-pointer items-center gap-1 text-xs">
            <input type="checkbox" className="size-3.5 accent-primary" checked={stage.tasks.includes(t)} onChange={() => toggle(t)} /> {STAGE_TASK_LABEL[t]}
          </label>
        ))}
      </fieldset>
      {stage.remarks && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{stage.remarks}</p>}
      {date && <p className="text-[11px] text-muted-foreground">Meeting {formatDate(date)}</p>}
    </div>
  );
}

/** Work progress (0-100 %) of a record's latest action; a Submitted action is always 100 %. */
function ProgressCell({ record, dept, editable }: { record: DeptRecord; dept: Department; editable: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const stage = record.stages[record.stages.length - 1];
  if (!stage) return <span className="text-muted-foreground">—</span>;
  async function save(progress: number) {
    setBusy(true);
    const r = await setStageAction(record.id, dept, stage.stageNo, stage.status, stage.remarks ?? "", stage.tasks, progress);
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success("Work progress updated");
    router.refresh();
  }
  if (editable && stage.status !== "submitted")
    return (
      <select aria-label={`Work progress of ${record.code}`} value={stage.progress} disabled={busy} onChange={(e) => void save(Number(e.target.value))}
        className="h-7 w-20 cursor-pointer rounded-md border bg-background px-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">
        {STAGE_PROGRESS.map((p) => <option key={p} value={p}>{p}%</option>)}
      </select>
    );
  return (
    <div className="w-24 space-y-1">
      <span className="text-xs font-medium tabular-nums">{stage.progress}%</span>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${stage.progress}%` }} /></div>
    </div>
  );
}

export function DepartmentTable({ items, total, page, pageSize, noun, canManage, dept }: { items: DeptRecord[]; total: number; page: number; pageSize: number; noun: string; canManage: boolean; dept: Department }) {
  const { update, params } = useUrlState();
  const router = useRouter();
  const [linksFor, setLinksFor] = useState<string | null>(null);
  const [returning, setReturning] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null); // the row whose status / tasks are being edited
  const firstNo = (page - 1) * pageSize;
  // one approval column per meeting, up to the most any listed record has (at least one)
  const maxStages = items.reduce((m, r) => Math.max(m, stageCount(r.meetingsCount)), 1);

  /** a record may leave the department once its latest action is Submitted with at least one task ticked */
  const ready = (r: DeptRecord) => { const l = r.stages[r.stages.length - 1]; return !!l && l.status === "submitted" && l.tasks.length > 0; };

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
          description={dept === "design" ? "Every new Marketing & Tender record appears here for approval." : "Records appear here after the Design Department sends them to Production."}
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
                <th className={plain}>Work Progress</th>
                <SortHead id="status">Tender Status</SortHead>
                <th className={plain}>Remarks</th>
                <th className={plain}>Action Needed</th>
                <SortHead id="links" className="whitespace-nowrap">Links</SortHead>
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
                        <TableCell>{k < n ? <StageCell record={r} stageNo={k + 1} dept={dept} editable={canManage && editing === r.id} /> : <span className="text-muted-foreground">—</span>}</TableCell>
                      </Fragment>
                    ))}
                    <TableCell><ProgressCell record={r} dept={dept} editable={canManage && editing === r.id} /></TableCell>
                    <TableCell><span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TENDER_STATUS_BADGE[r.status]}`}>{TENDER_STATUS_LABEL[r.status]}</span></TableCell>
                    <TableCell className="min-w-48 max-w-64 whitespace-pre-wrap text-muted-foreground">{dash(r.remarks)}</TableCell>
                    <TableCell className="min-w-48 max-w-64 whitespace-pre-wrap">{dash(r.actionNeeded)}</TableCell>
                    <TableCell>
                      <Button variant="outline" size="sm" onClick={() => setLinksFor(r.id)} aria-label={`Links for ${r.code}`}>
                        <Link2 /> {r.linkCount} {r.linkCount === 1 ? "link" : "links"}
                      </Button>
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${r.code}`} />}><MoreHorizontal /></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          {canManage && <DropdownMenuItem onClick={() => setEditing(editing === r.id ? null : r.id)}><Pencil /> {editing === r.id ? "Done editing" : "Edit"}</DropdownMenuItem>}
                          <DropdownMenuItem onClick={() => setLinksFor(r.id)}><Link2 /> Links</DropdownMenuItem>
                          {canManage && mine && (
                            <DropdownMenuItem disabled={returning === r.id || !ready(r)} onClick={() => void giveBack(r)} title={ready(r) ? undefined : "Set the latest action to Submitted and tick the completed tasks first"}><CornerUpLeft /> Return to Marketing</DropdownMenuItem>
                          )}
                          {canManage && mine && dept === "design" && r.status === "won" && (
                            <DropdownMenuItem disabled={returning === r.id || !ready(r)} onClick={() => void sendOn(r)}><Factory /> Send to Production</DropdownMenuItem>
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
      <LinksDialog tenderId={linksFor} dept={dept} onClose={() => setLinksFor(null)} />
    </section>
  );
}
