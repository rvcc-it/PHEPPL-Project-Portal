"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Receipt, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { Field } from "@/components/common/form-field";
import { formatDate, formatMoney } from "@/lib/format";
import { billHeading, billSchema, type BillInput, type BillKind } from "@/lib/bills-schema";
import { createBillAction, deleteBillAction, listProjectBillsAction, updateBillAction } from "@/actions/bills";
import type { Bill } from "@/server/services/bills";

type Loaded = {
  code: string; name: string; client: string; value: number | null; canManage: boolean; advance: Bill | null; bills: Bill[]; total: number; balance: number | null;
  months: { month: string; amount: number }[];
};
type Editing = { kind: BillKind; bill: Bill | null };

const monthLabel = (m: string) => (m === "none" ? "No date" : new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" }));

function BillForm({ projectId, editing, nextNo, onDone, onCancel }: { projectId: string; editing: Editing; nextNo: number; onDone: () => void; onCancel: () => void }) {
  const { kind, bill } = editing;
  const title = kind === "advance" ? "Advance paid" : billHeading(bill?.no ?? nextNo);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<BillInput>({
    resolver: zodResolver(billSchema),
    defaultValues: bill ? { billDate: bill.date ?? "", amount: String(Number(bill.amount)), remarks: bill.remarks ?? "" } : { billDate: new Date().toISOString().slice(0, 10), amount: "", remarks: "" },
  });
  async function onSubmit(v: BillInput) {
    const r = bill ? await updateBillAction(bill.id, v) : await createBillAction(projectId, v, kind);
    if (!r.ok) {
      Object.entries(r.fieldErrors ?? {}).forEach(([k, m]) => setError(k as keyof BillInput, { message: m }));
      return toast.error(r.error);
    }
    toast.success(`${title} ${bill ? "updated" : "saved"}`);
    onDone();
  }
  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-3 rounded-lg border border-dashed p-4">
      <p className="text-sm font-medium">{bill ? `Edit ${title}` : `Add ${title}`}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date" htmlFor="bdate" error={errors.billDate?.message}><Input id="bdate" type="date" {...register("billDate")} /></Field>
        <Field label="Amount (INR)" htmlFor="bamount" required error={errors.amount?.message}><Input id="bamount" inputMode="decimal" placeholder="0.00" {...register("amount")} aria-invalid={!!errors.amount} /></Field>
      </div>
      <Field label="Remarks" htmlFor="bremarks" error={errors.remarks?.message}><Textarea id="bremarks" rows={2} {...register("remarks")} /></Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>Cancel</Button>
        <Button type="submit" disabled={isSubmitting}>{isSubmitting && <Loader2 className="animate-spin" />} {bill ? "Save changes" : "Save"}</Button>
      </div>
    </form>
  );
}

/** Advance paid and Billing 1, 2, 3 ... of one Won project. readOnly (Accounts) hides every edit control. */
export function BillsPanel({ projectId, readOnly = false }: { projectId: string; readOnly?: boolean }) {
  const router = useRouter();
  const [result, setResult] = useState<{ id: string; data?: Loaded; error?: string } | null>(null);
  const [form, setForm] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<Bill | null>(null);
  const data = result?.id === projectId ? (result.data ?? null) : null;
  const error = result?.id === projectId ? (result.error ?? null) : null;

  const load = useCallback(async () => {
    const r = await listProjectBillsAction(projectId);
    setResult(r.ok ? { id: projectId, data: r.data as Loaded } : { id: projectId, error: r.error });
  }, [projectId]);
  useEffect(() => {
    let live = true;
    void listProjectBillsAction(projectId).then((r) => {
      if (live) setResult(r.ok ? { id: projectId, data: r.data as Loaded } : { id: projectId, error: r.error });
    });
    return () => {
      live = false;
    };
  }, [projectId]);
  const changed = async () => {
    setForm(null);
    await load();
    router.refresh();
  };

  if (error) return <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>;
  if (!data) return <div className="grid place-items-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  const canEdit = !readOnly && data.canManage;
  const nextNo = (data.bills[data.bills.length - 1]?.no ?? 0) + 1;
  const rows: { key: string; title: string; bill: Bill }[] = [
    ...(data.advance ? [{ key: data.advance.id, title: "Advance paid", bill: data.advance }] : []),
    ...data.bills.map((b) => ({ key: b.id, title: billHeading(b.no), bill: b })),
  ];

  return (
    <div className="grid gap-4">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Project value", data.value === null ? "—" : formatMoney(data.value)],
          ["Advance paid", formatMoney(data.advance ? data.advance.amount : 0)],
          ["Total amt", formatMoney(data.total)],
          ["Balance", data.balance === null ? "—" : formatMoney(data.balance)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg border bg-muted/30 p-2.5"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="text-sm font-semibold tabular-nums">{v}</dd></div>
        ))}
      </dl>
      {canEdit && form === null && (
        <div className="flex flex-wrap justify-end gap-2">
          {!data.advance && <Button variant="outline" onClick={() => setForm({ kind: "advance", bill: null })}><Plus /> Add advance paid</Button>}
          <Button onClick={() => setForm({ kind: "bill", bill: null })}><Plus /> Add {billHeading(nextNo)}</Button>
        </div>
      )}
      {canEdit && form !== null && <BillForm key={form.bill?.id ?? form.kind} projectId={projectId} editing={form} nextNo={nextNo} onDone={() => void changed()} onCancel={() => setForm(null)} />}
      {rows.length === 0 ? (
        <div className="grid place-items-center gap-1 rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground"><Receipt className="size-6" /> No advance or billing recorded yet.</div>
      ) : (
        <ul className="divide-y rounded-lg border">
          {rows.map(({ key, title, bill }) => (
            <li key={key} className="flex flex-wrap items-start gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{bill.date ? formatDate(bill.date) : "No date"}</p>
                {bill.remarks && <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{bill.remarks}</p>}
              </div>
              <p className="text-sm font-semibold tabular-nums">{formatMoney(bill.amount)}</p>
              {canEdit && (
                <div className="flex">
                  <Button variant="ghost" size="icon-sm" aria-label={`Edit ${title}`} onClick={() => setForm({ kind: bill.kind, bill })}><Pencil /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete ${title}`} onClick={() => setDeleting(bill)}><Trash2 className="text-destructive" /></Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {data.months.length > 0 && (
        <div className="rounded-lg border p-3">
          <p className="mb-2 text-xs font-medium text-muted-foreground">Month wise (advance + billings)</p>
          <ul className="grid gap-1 text-sm">
            {data.months.map((m) => <li key={m.month} className="flex justify-between"><span>{monthLabel(m.month)}</span><span className="font-medium tabular-nums">{formatMoney(m.amount)}</span></li>)}
          </ul>
        </div>
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete entry?"
        description={<><b>{deleting ? (deleting.kind === "advance" ? "Advance paid" : billHeading(deleting.no)) : ""}</b> ({deleting ? formatMoney(deleting.amount) : ""}) will be deleted{deleting?.kind === "bill" ? " and the remaining billings renumbered" : ""}.</>}
        successMessage="Entry deleted"
        onConfirm={() => deleteBillAction(deleting!.id)}
        onSuccess={() => void changed()}
      />
    </div>
  );
}
