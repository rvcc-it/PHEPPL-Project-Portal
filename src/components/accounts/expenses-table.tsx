"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, MoreHorizontal, Pencil, Plus, Receipt, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { Field } from "@/components/common/form-field";
import { NativeSelect } from "@/components/common/native-select";
import { Pagination } from "@/components/common/pagination";
import { SearchInput } from "@/components/common/search-input";
import { SortHead } from "@/components/common/sort-head";
import { useUrlState } from "@/hooks/use-url-state";
import { formatMoney } from "@/lib/format";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL, currentMonth, monthLabel } from "@/lib/accounts-constants";
import { expenseSchema, type ExpenseInput } from "@/lib/accounts-schema";
import { createExpenseAction, deleteExpenseAction, updateExpenseAction } from "@/actions/accounts";
import type { Expense } from "@/server/services/expenses";

const dash = (v?: string | null) => v || <span className="text-muted-foreground">—</span>;

function ExpenseDialog({ open, expense, onClose }: { open: boolean; expense: Expense | null; onClose: () => void }) {
  const router = useRouter();
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm<ExpenseInput>({
    resolver: zodResolver(expenseSchema),
    values: expense
      ? { month: expense.month, category: expense.category, description: expense.description ?? "", amount: String(Number(expense.amount)) }
      : { month: currentMonth(), category: "overhead", description: "", amount: "" },
  });

  async function onSubmit(v: ExpenseInput) {
    const r = expense ? await updateExpenseAction(expense.id, v) : await createExpenseAction(v);
    if (!r.ok) {
      Object.entries(r.fieldErrors ?? {}).forEach(([k, m]) => setError(k as keyof ExpenseInput, { message: m }));
      toast.error(r.error);
      return;
    }
    toast.success(expense ? "Expense updated" : "Expense added");
    reset();
    onClose();
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !isSubmitting && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{expense ? "Edit expense" : "Add company expense"}</DialogTitle>
          <DialogDescription>Record what the company spent in a month. Add one entry per expense type, as many as you need.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Month" htmlFor="month" required error={errors.month?.message}>
              <Input id="month" type="month" className="h-10 text-sm" {...register("month")} aria-invalid={!!errors.month} />
            </Field>
            <Field label="Amount (INR)" htmlFor="amount" required error={errors.amount?.message}>
              <Input id="amount" inputMode="decimal" className="h-10 text-sm" placeholder="0.00" {...register("amount")} aria-invalid={!!errors.amount} />
            </Field>
          </div>
          <Field label="Expense type" htmlFor="category" required error={errors.category?.message}>
            <NativeSelect id="category" className="h-10 text-sm" {...register("category")}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{EXPENSE_CATEGORY_LABEL[c]}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Details" htmlFor="description" error={errors.description?.message} hint="Optional, e.g. office rent – head office, internet bill.">
            <Input id="description" className="h-10 text-sm" maxLength={500} {...register("description")} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting && <Loader2 className="animate-spin" />} {expense ? "Save changes" : "Add expense"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ExpensesTable({ items, total, sum, page, pageSize, canManage }: { items: Expense[]; total: number; sum: number; page: number; pageSize: number; canManage: boolean }) {
  const { update, params } = useUrlState();
  const [dialog, setDialog] = useState<{ expense: Expense | null } | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const firstNo = (page - 1) * pageSize;
  const add = canManage ? <Button onClick={() => setDialog({ expense: null })}><Plus /> Add expense</Button> : undefined;

  return (
    <section className="rounded-xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
        <SearchInput placeholder="Search details…" className="w-full sm:w-64" />
        <Input type="month" aria-label="Filter by month" className="w-44" value={params.get("month") ?? ""} onChange={(e) => update({ month: e.target.value || null })} />
        <NativeSelect className="w-56" aria-label="Filter by type" value={params.get("category") ?? ""} onChange={(e) => update({ category: e.target.value || null })}>
          <option value="">All expense types</option>
          {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{EXPENSE_CATEGORY_LABEL[c]}</option>)}
        </NativeSelect>
        {add && <div className="ml-auto">{add}</div>}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No expenses found"
          description={canManage ? "Add the company's monthly expenses, or change the filters." : "Nothing matches the current filters."}
          action={add}
        />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-14 text-center whitespace-nowrap">Sl. No.</TableHead>
                <SortHead id="month" className="whitespace-nowrap">Month</SortHead>
                <SortHead id="category" className="whitespace-nowrap">Expense Type</SortHead>
                <SortHead id="description">Details</SortHead>
                <SortHead id="amount" className="whitespace-nowrap">Amount</SortHead>
                {canManage && <th className="w-10" aria-label="Actions" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((e, i) => (
                <TableRow key={e.id}>
                  <TableCell className="text-center text-xs tabular-nums text-muted-foreground">{firstNo + i + 1}</TableCell>
                  <TableCell className="whitespace-nowrap font-medium">{monthLabel(e.month)}</TableCell>
                  <TableCell className="whitespace-nowrap">{EXPENSE_CATEGORY_LABEL[e.category]}</TableCell>
                  <TableCell className="min-w-48 max-w-96 whitespace-pre-wrap text-muted-foreground">{dash(e.description)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums whitespace-nowrap">{formatMoney(e.amount)}</TableCell>
                  {canManage && (
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${EXPENSE_CATEGORY_LABEL[e.category]} ${monthLabel(e.month)}`} />}><MoreHorizontal /></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-40">
                          <DropdownMenuItem onClick={() => setDialog({ expense: e })}><Pencil /> Edit</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(e)}><Trash2 /> Delete</DropdownMenuItem>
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
      <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
        <span className="text-muted-foreground">Total of the {total} {total === 1 ? "entry" : "entries"} matching the filters</span>
        <span className="text-base font-semibold tabular-nums">{formatMoney(sum)}</span>
      </div>
      <Pagination total={total} page={page} pageSize={pageSize} noun="entries" />

      <ExpenseDialog open={!!dialog} expense={dialog?.expense ?? null} onClose={() => setDialog(null)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete expense?"
        description={<>{deleting ? `${EXPENSE_CATEGORY_LABEL[deleting.category]} – ${monthLabel(deleting.month)} – ${formatMoney(deleting.amount)}` : ""} will be permanently deleted.</>}
        successMessage="Expense deleted"
        onConfirm={() => deleteExpenseAction(deleting!.id)}
      />
    </section>
  );
}
