"use client";
import { useState } from "react";
import Link from "next/link";
import { MoreHorizontal, Pencil, Plus, Trash2, UserRound } from "lucide-react";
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
import { STAFF_STATUSES, STAFF_STATUS_BADGE, STAFF_STATUS_LABEL, ageFrom } from "@/lib/hr-constants";
import { deleteStaffAction } from "@/actions/hr";
import type { Staff } from "@/server/services/staff";

const dash = (v?: string | null) => v || <span className="text-muted-foreground">—</span>;

export function StaffTable({ items, total, page, pageSize, canManage }: { items: Staff[]; total: number; page: number; pageSize: number; canManage: boolean }) {
  const { update, params } = useUrlState();
  const [deleting, setDeleting] = useState<Staff | null>(null);
  const firstNo = (page - 1) * pageSize;

  return (
    <section className="rounded-xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
        <SearchInput placeholder="Search name, employee no., mail, department…" className="w-full sm:w-80" />
        <NativeSelect className="w-44" aria-label="Filter by status" value={params.get("status") ?? ""} onChange={(e) => update({ status: e.target.value || null })}>
          <option value="">All statuses</option>
          {STAFF_STATUSES.map((s) => <option key={s} value={s}>{STAFF_STATUS_LABEL[s]}</option>)}
        </NativeSelect>
        {canManage && <Link href="/hr/staff/new" className="ml-auto"><Button><Plus /> Add employee</Button></Link>}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={UserRound}
          title="No employees found"
          description={canManage ? "Add your first employee, or change the search / status filter." : "Nothing matches the current search or filter."}
          action={canManage ? <Link href="/hr/staff/new"><Button><Plus /> Add employee</Button></Link> : undefined}
        />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-14 text-center whitespace-nowrap">Sl. No.</TableHead>
                <SortHead id="empno" className="whitespace-nowrap">Employee No.</SortHead>
                <SortHead id="name">Name</SortHead>
                <SortHead id="email">Mail ID</SortHead>
                <SortHead id="department">Department</SortHead>
                <SortHead id="title">Designation</SortHead>
                <SortHead id="joining" className="whitespace-nowrap">Joining Date</SortHead>
                <SortHead id="dob" className="whitespace-nowrap">Date of Birth</SortHead>
                <TableHead>Age</TableHead>
                <TableHead className="text-center">Assets</TableHead>
                <SortHead id="salary" className="whitespace-nowrap">Salary</SortHead>
                <SortHead id="expenses" className="whitespace-nowrap">Other Expenses</SortHead>
                <SortHead id="total" className="whitespace-nowrap">Total</SortHead>
                <SortHead id="status">Status</SortHead>
                {canManage && <th className="w-10" aria-label="Actions" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((s, i) => {
                const age = ageFrom(s.dateOfBirth);
                return (
                  <TableRow key={s.id}>
                    <TableCell className="text-center text-xs tabular-nums text-muted-foreground">{firstNo + i + 1}</TableCell>
                    <TableCell className="font-mono text-xs whitespace-nowrap">{s.empNo}</TableCell>
                    <TableCell className="min-w-44 font-medium">{s.fullName}</TableCell>
                    <TableCell className="text-muted-foreground">{dash(s.email)}</TableCell>
                    <TableCell className="whitespace-nowrap">{dash(s.department)}</TableCell>
                    <TableCell className="whitespace-nowrap">{dash(s.jobTitle)}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(s.joiningDate)}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(s.dateOfBirth)}</TableCell>
                    <TableCell className="tabular-nums">{age === null ? <span className="text-muted-foreground">—</span> : age}</TableCell>
                    <TableCell className="text-center tabular-nums">{s.assetCount}</TableCell>
                    <TableCell className="text-right tabular-nums whitespace-nowrap">{formatMoney(s.salary)}</TableCell>
                    <TableCell className="text-right tabular-nums whitespace-nowrap">{formatMoney(s.otherExpenses)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums whitespace-nowrap">{s.salary === null && s.otherExpenses === null ? "—" : formatMoney(Number(s.salary ?? 0) + Number(s.otherExpenses ?? 0))}</TableCell>
                    <TableCell><span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STAFF_STATUS_BADGE[s.status]}`}>{STAFF_STATUS_LABEL[s.status]}</span></TableCell>
                    {canManage && (
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${s.empNo}`} />}><MoreHorizontal /></DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-40">
                            <DropdownMenuItem render={<Link href={`/hr/staff/${s.id}/edit`} />}><Pencil /> Edit</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(s)}><Trash2 /> Delete</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <Pagination total={total} page={page} pageSize={pageSize} noun="employees" />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete employee?"
        description={<><b>{deleting?.empNo}</b> – {deleting?.fullName} will be permanently deleted. Consider setting the status to Resigned instead to keep the history.</>}
        successMessage="Employee deleted"
        onConfirm={() => deleteStaffAction(deleting!.id)}
      />
    </section>
  );
}
