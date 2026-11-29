"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { changeDepartmentStatusAction } from "@/actions/departments";
import { Paperclip, PencilRuler } from "lucide-react";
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
import { TENDER_STATUSES, TENDER_STATUS_BADGE, TENDER_STATUS_LABEL, TENDER_WORK_TYPE_LABEL } from "@/lib/tender-constants";
import type { DeptRecord } from "@/server/services/departments";

const dash = (v?: string | null) => v || <span className="text-muted-foreground">—</span>;

export function DepartmentTable({ items, total, page, pageSize, noun, canManage }: { items: DeptRecord[]; total: number; page: number; pageSize: number; noun: string; canManage: boolean }) {
  const { update, params } = useUrlState();
  const router = useRouter();
  const [filesFor, setFilesFor] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  async function changeStatus(id: string, status: string) {
    setPending(id);
    const r = await changeDepartmentStatusAction(id, status);
    setPending(null);
    if (!r.ok) return toast.error(r.error);
    toast.success(r.data.projectCode ? `Status updated – project ${r.data.projectCode} created` : "Status updated");
    router.refresh();
  }
  const firstNo = (page - 1) * pageSize;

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
        <EmptyState icon={PencilRuler} title={`No ${noun} yet`} description="Records appear here automatically based on the type of work set in Marketing & Tender." />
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
                <SortHead id="start" className="whitespace-nowrap">Start Date</SortHead>
                <SortHead id="finalised" className="whitespace-nowrap">Finalised Date</SortHead>
                <SortHead id="status">Status</SortHead>
                <SortHead id="files" className="whitespace-nowrap">Files</SortHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((r, i) => (
                <TableRow key={r.id}>
                  <TableCell className="text-center text-xs tabular-nums text-muted-foreground">{firstNo + i + 1}</TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">{r.code}</TableCell>
                  <TableCell className="min-w-48 font-medium">{r.name}</TableCell>
                  <TableCell className="whitespace-nowrap">{dash(r.sourcePerson)}</TableCell>
                  <TableCell className="whitespace-nowrap">{r.workType === "other" ? `Others – ${r.workTypeOther ?? ""}` : TENDER_WORK_TYPE_LABEL[r.workType]}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(r.startDate)}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(r.finalisedDate)}</TableCell>
                  <TableCell>
                    {canManage ? (
                      <select
                        aria-label={`Status of ${r.code}`}
                        value={r.status}
                        disabled={pending === r.id}
                        onChange={(e) => void changeStatus(r.id, e.target.value)}
                        className={`h-7 cursor-pointer rounded-full border-0 px-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${TENDER_STATUS_BADGE[r.status]}`}
                      >
                        {TENDER_STATUSES.map((s) => <option key={s} value={s} className="bg-background text-foreground">{TENDER_STATUS_LABEL[s]}</option>)}
                      </select>
                    ) : (
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TENDER_STATUS_BADGE[r.status]}`}>{TENDER_STATUS_LABEL[r.status]}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Button variant="outline" size="sm" onClick={() => setFilesFor(r.id)} aria-label={`Files for ${r.code}`}>
                      <Paperclip /> {r.fileCount} {r.fileCount === 1 ? "file" : "files"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Pagination total={total} page={page} pageSize={pageSize} noun="records" />
      <FilesDialog tenderId={filesFor} onClose={() => setFilesFor(null)} />
    </section>
  );
}
