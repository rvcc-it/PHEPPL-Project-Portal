"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { Field } from "@/components/common/form-field";
import { NativeSelect } from "@/components/common/native-select";
import { formatDate, formatMoney } from "@/lib/format";
import { KIND_TEXT, PURCHASE_STATUSES, PURCHASE_STATUS_BADGE, PURCHASE_STATUS_LABEL, purchaseHeading, type PurchaseKind } from "@/lib/purchases-constants";
import { purchaseSchema, type PurchaseInput } from "@/lib/purchases-schema";
import { createPurchaseAction, deletePurchaseAction, listProjectPurchasesAction, setPurchasePaidAction, updatePurchaseAction } from "@/actions/purchases";
import type { Purchase } from "@/server/services/purchases";

type Loaded = { code: string; name: string; won: boolean; canManage: boolean; canMarkPaid: boolean; purchases: Purchase[]; total: number };

function PurchaseForm({ projectId, kind, purchase, nextNo, onDone, onCancel }: { projectId: string; kind: PurchaseKind; purchase: Purchase | null; nextNo: number; onDone: () => void; onCancel: () => void }) {
  const T = KIND_TEXT[kind];
  const { register, handleSubmit, setError, control, formState: { errors, isSubmitting } } = useForm<PurchaseInput>({
    resolver: zodResolver(purchaseSchema),
    defaultValues: purchase
      ? { purchaseDate: purchase.date ?? "", supplier: purchase.supplier ?? "", description: purchase.description, amount: String(Number(purchase.amount)), additionalCost: Number(purchase.additionalCost) ? String(Number(purchase.additionalCost)) : "", status: purchase.status, remarks: purchase.remarks ?? "" }
      : { purchaseDate: new Date().toISOString().slice(0, 10), supplier: "", description: "", amount: "", additionalCost: "", status: "planned", remarks: "" },
  });
  const [amt, extra] = useWatch({ control, name: ["amount", "additionalCost"] });
  const total = (Number(amt) || 0) + (Number(extra) || 0);
  async function onSubmit(v: PurchaseInput) {
    const r = purchase ? await updatePurchaseAction(purchase.id, v) : await createPurchaseAction(projectId, v, kind);
    if (!r.ok) {
      Object.entries(r.fieldErrors ?? {}).forEach(([k, m]) => setError(k as keyof PurchaseInput, { message: m }));
      return toast.error(r.error);
    }
    toast.success(`${T.one} ${purchase ? "updated" : "added"}`);
    onDone();
  }
  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-3 rounded-lg border border-dashed p-4">
      <p className="text-sm font-medium">{purchase ? `Edit ${purchaseHeading(purchase.no, kind)}` : `Add ${purchaseHeading(nextNo, kind)}`}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Purchase date" htmlFor="pdate" error={errors.purchaseDate?.message}><Input id="pdate" type="date" {...register("purchaseDate")} /></Field>
        <Field label="Status" htmlFor="pstatus" required error={errors.status?.message}>
          <NativeSelect id="pstatus" {...register("status")}>{PURCHASE_STATUSES.map((s) => <option key={s} value={s}>{PURCHASE_STATUS_LABEL[s]}</option>)}</NativeSelect>
        </Field>
        <Field label={T.party} htmlFor="psupplier" error={errors.supplier?.message}><Input id="psupplier" maxLength={200} {...register("supplier")} /></Field>
        <Field label="Amount (INR)" htmlFor="pamount" required error={errors.amount?.message}><Input id="pamount" inputMode="decimal" placeholder="0.00" {...register("amount")} aria-invalid={!!errors.amount} /></Field>
        <Field label="Additional cost (INR)" htmlFor="pextra" error={errors.additionalCost?.message}><Input id="pextra" inputMode="decimal" placeholder="0.00" {...register("additionalCost")} aria-invalid={!!errors.additionalCost} /></Field>
        <Field label="Total (INR)" htmlFor="ptotal" hint="Amount + additional cost"><Input id="ptotal" value={formatMoney(total)} readOnly disabled className="font-semibold tabular-nums" /></Field>
      </div>
      <Field label={T.what} htmlFor="pdesc" required error={errors.description?.message}><Input id="pdesc" maxLength={500} placeholder={T.whatHint} {...register("description")} aria-invalid={!!errors.description} /></Field>
      <Field label="Remarks" htmlFor="premarks" error={errors.remarks?.message}><Textarea id="premarks" rows={2} {...register("remarks")} /></Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>Cancel</Button>
        <Button type="submit" disabled={isSubmitting}>{isSubmitting && <Loader2 className="animate-spin" />} {purchase ? "Save changes" : `Add ${T.one.toLowerCase()}`}</Button>
      </div>
    </form>
  );
}

/** All purchases of one Won project: list, and (with manage permission) add / edit / delete. Used in the Purchases section and on the project page. */
/** mode "view": read only, nothing can be changed (project page). mode "accounts": read only, except that Accounts can switch a row between Paid and Unpaid. */
export function PurchasesPanel({ projectId, kind = "purchase", mode = "purchases" }: { projectId: string; kind?: PurchaseKind; mode?: "purchases" | "accounts" | "view" }) {
  const T = KIND_TEXT[kind];
  const router = useRouter();
  const [result, setResult] = useState<{ id: string; data?: Loaded; error?: string } | null>(null);
  const [form, setForm] = useState<Purchase | "new" | null>(null);
  const [deleting, setDeleting] = useState<Purchase | null>(null);
  const data = result?.id === projectId ? (result.data ?? null) : null;
  const error = result?.id === projectId ? (result.error ?? null) : null;

  const load = useCallback(async () => {
    const r = await listProjectPurchasesAction(projectId, kind);
    setResult(r.ok ? { id: projectId, data: r.data as Loaded } : { id: projectId, error: r.error });
  }, [projectId, kind]);

  useEffect(() => {
    let live = true;
    void listProjectPurchasesAction(projectId, kind).then((r) => {
      if (live) setResult(r.ok ? { id: projectId, data: r.data as Loaded } : { id: projectId, error: r.error });
    });
    return () => {
      live = false;
    };
  }, [projectId, kind]);

  const changed = async () => {
    setForm(null);
    await load();
    router.refresh();
  };

  if (error) return <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>;
  if (!data) return <div className="grid place-items-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  const canEdit = mode === "purchases" && data.canManage;
  const canPay = mode === "accounts" && data.canMarkPaid;
  const setPaid = async (p: Purchase, paid: boolean) => {
    const r = await setPurchasePaidAction(p.id, paid);
    if (!r.ok) return toast.error(r.error);
    toast.success(`${purchaseHeading(p.no, kind)} marked ${paid ? "Paid" : "Unpaid"}`);
    await changed();
  };
  const nextNo = (data.purchases[data.purchases.length - 1]?.no ?? 0) + 1;

  return (
    <div className="grid gap-4">
      {!data.won && <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{T.many} are recorded on Won projects only.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{data.purchases.length} {(data.purchases.length === 1 ? T.one : T.many).toLowerCase()} · total <b className="text-foreground tabular-nums">{formatMoney(data.total)}</b></p>
        {canEdit && form === null && <Button onClick={() => setForm("new")}><Plus /> Add {purchaseHeading(nextNo, kind)}</Button>}
      </div>
      {canEdit && form !== null && (
        <PurchaseForm key={form === "new" ? "new" : form.id} projectId={projectId} kind={kind} purchase={form === "new" ? null : form} nextNo={nextNo} onDone={() => void changed()} onCancel={() => setForm(null)} />
      )}
      {data.purchases.length === 0 ? (
        <div className="grid place-items-center gap-1 rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground"><ShoppingCart className="size-6" /> No {T.many.toLowerCase()} recorded yet.</div>
      ) : (
        <ul className="divide-y rounded-lg border">
          {data.purchases.map((p) => (
            <li key={p.id} className="flex flex-wrap items-start gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{purchaseHeading(p.no, kind)}</span>
                  {canPay ? (
                    <NativeSelect aria-label={`Payment status of ${purchaseHeading(p.no, kind)}`} className="h-7 w-28 text-xs" value={p.status === "paid" ? "paid" : "unpaid"} onChange={(e) => void setPaid(p, e.target.value === "paid")}>
                      <option value="unpaid">Unpaid</option>
                      <option value="paid">Paid</option>
                    </NativeSelect>
                  ) : mode === "accounts" ? (
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${p.status === "paid" ? PURCHASE_STATUS_BADGE.paid : PURCHASE_STATUS_BADGE.delivered}`}>{p.status === "paid" ? "Paid" : "Unpaid"}</span>
                  ) : (
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PURCHASE_STATUS_BADGE[p.status]}`}>{PURCHASE_STATUS_LABEL[p.status]}</span>
                  )}
                </div>
                <p className="mt-1 text-sm">{p.description}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{[p.supplier, p.date ? formatDate(p.date) : null].filter(Boolean).join(" · ") || "—"}</p>
                {p.remarks && <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{p.remarks}</p>}
              </div>
              <div className="text-right"><p className="text-sm font-semibold tabular-nums">{formatMoney(p.total)}</p>{Number(p.additionalCost) > 0 && <p className="text-xs text-muted-foreground tabular-nums">{formatMoney(p.amount)} + {formatMoney(p.additionalCost)} additional</p>}</div>
              {canEdit && (
                <div className="flex">
                  <Button variant="ghost" size="icon-sm" aria-label={`Edit ${purchaseHeading(p.no, kind)}`} onClick={() => setForm(p)}><Pencil /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete ${purchaseHeading(p.no, kind)}`} onClick={() => setDeleting(p)}><Trash2 className="text-destructive" /></Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${T.one.toLowerCase()}?`}
        description={<><b>{deleting ? purchaseHeading(deleting.no, kind) : ""}</b> – {deleting?.description} will be deleted and the remaining {T.many.toLowerCase()} renumbered.</>}
        successMessage={`${T.one} deleted`}
        onConfirm={() => deletePurchaseAction(deleting!.id)}
        onSuccess={() => void changed()}
      />
    </div>
  );
}
