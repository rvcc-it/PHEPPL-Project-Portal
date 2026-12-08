"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ClipboardList, Loader2, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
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
import { formatDate, formatMoney } from "@/lib/format";
import { TENDER_WORK_TYPES, TENDER_WORK_TYPE_LABEL, rateTone } from "@/lib/tender-constants";
import { enquirySchema, type EnquiryInput } from "@/lib/enquiry-schema";
import { createEnquiryAction, deleteEnquiryAction, updateEnquiryAction } from "@/actions/enquiries";
import type { Enquiry } from "@/server/services/enquiries";

const dash = (v?: string | null) => v || <span className="text-muted-foreground">—</span>;
const ctl = "h-10 text-sm";


function EnquiryDialog({ open, enquiry, onClose }: { open: boolean; enquiry: Enquiry | null; onClose: () => void }) {
  const router = useRouter();
  const { register, handleSubmit, setError, reset, watch, formState: { errors, isSubmitting } } = useForm<EnquiryInput>({
    resolver: zodResolver(enquirySchema),
    values: enquiry
      ? { enquiryDate: enquiry.date ?? "", name: enquiry.name, location: enquiry.location ?? "", clientName: enquiry.clientName ?? "", sourcePerson: enquiry.sourcePerson ?? "", workType: enquiry.workType, workTypeOther: enquiry.workTypeOther ?? "", qty: enquiry.qty ?? "", approvedBudget: enquiry.approvedBudget ?? "", predictionRate: enquiry.predictionRate ?? "" }
      : { enquiryDate: new Date().toISOString().slice(0, 10), name: "", location: "", clientName: "", sourcePerson: "", workType: "civil_pmc", workTypeOther: "", qty: "", approvedBudget: "", predictionRate: "" },
  });
  const workType = watch("workType");

  async function onSubmit(v: EnquiryInput) {
    const r = enquiry ? await updateEnquiryAction(enquiry.id, v) : await createEnquiryAction(v);
    if (!r.ok) {
      Object.entries(r.fieldErrors ?? {}).forEach(([k, m]) => setError(k as keyof EnquiryInput, { message: m }));
      toast.error(r.error);
      return;
    }
    const made = (r.data as { code?: string } | undefined)?.code;
    toast.success(enquiry ? "Enquiry updated" : `Enquiry added${made ? ` – ${made}` : ""}`);
    reset();
    onClose();
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !isSubmitting && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{enquiry ? `Edit ${enquiry.code}` : "New tender enquiry"}</DialogTitle>
          <DialogDescription>{enquiry ? enquiry.name : "The tender number (PHEPPL-TEN-001, 002 …) is generated automatically when you save."}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tender no." htmlFor="code"><Input id="code" className={`${ctl} font-mono`} value={enquiry?.code ?? "Auto-generated on save"} readOnly disabled /></Field>
            <Field label="Date" htmlFor="enquiryDate" error={errors.enquiryDate?.message}><Input id="enquiryDate" type="date" className={ctl} {...register("enquiryDate")} /></Field>
            <Field label="Tender name" htmlFor="name" required error={errors.name?.message}><Input id="name" className={ctl} {...register("name")} aria-invalid={!!errors.name} /></Field>
            <Field label="Location" htmlFor="location" error={errors.location?.message}><Input id="location" className={ctl} {...register("location")} /></Field>
            <Field label="Client" htmlFor="clientName" error={errors.clientName?.message}><Input id="clientName" className={ctl} {...register("clientName")} /></Field>
            <Field label="Source person" htmlFor="sourcePerson" error={errors.sourcePerson?.message}><Input id="sourcePerson" className={ctl} {...register("sourcePerson")} /></Field>
            <Field label="Qty" htmlFor="qty" error={errors.qty?.message} hint="e.g. 275 MT"><Input id="qty" className={ctl} maxLength={100} {...register("qty")} /></Field>
            <Field label="Approved budget (INR)" htmlFor="approvedBudget" error={errors.approvedBudget?.message}><Input id="approvedBudget" inputMode="decimal" className={ctl} placeholder="0.00" {...register("approvedBudget")} aria-invalid={!!errors.approvedBudget} /></Field>
            <Field label="Prediction rate (%)" htmlFor="predictionRate" error={errors.predictionRate?.message} hint="Chance of winning this tender, 0 – 100.">
              <Input id="predictionRate" inputMode="decimal" className={ctl} placeholder="e.g. 60" {...register("predictionRate")} aria-invalid={!!errors.predictionRate} />
            </Field>
            <Field label="Type of work" htmlFor="workType" required error={errors.workType?.message}>
              <NativeSelect id="workType" className={ctl} {...register("workType")}>
                {TENDER_WORK_TYPES.map((w) => <option key={w} value={w}>{TENDER_WORK_TYPE_LABEL[w]}</option>)}
              </NativeSelect>
            </Field>
            {workType === "other" && (
              <Field label="Specify type of work" htmlFor="workTypeOther" required error={errors.workTypeOther?.message}>
                <Input id="workTypeOther" className={ctl} {...register("workTypeOther")} aria-invalid={!!errors.workTypeOther} />
              </Field>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting && <Loader2 className="animate-spin" />} {enquiry ? "Save changes" : "Add enquiry"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EnquiriesTable({ items, total, page, pageSize, canManage }: { items: Enquiry[]; total: number; page: number; pageSize: number; canManage: boolean }) {
  const [dialog, setDialog] = useState<{ enquiry: Enquiry | null } | null>(null);
  const [deleting, setDeleting] = useState<Enquiry | null>(null);
  const firstNo = (page - 1) * pageSize;
  const add = canManage ? <Button onClick={() => setDialog({ enquiry: null })}><Plus /> New enquiry</Button> : undefined;

  return (
    <section className="rounded-xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
        <SearchInput placeholder="Search tender no., name, client, location…" className="w-full sm:w-80" />
        {add && <div className="ml-auto">{add}</div>}
      </div>
      {items.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No tender enquiries" description={canManage ? "Add the first tender enquiry, or change the search." : "Nothing matches the search."} action={add} />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-14 text-center whitespace-nowrap">Sl. No.</TableHead>
                <SortHead id="code" className="whitespace-nowrap">Tender No.</SortHead>
                <SortHead id="date">Date</SortHead>
                <SortHead id="name">Tender Name</SortHead>
                <SortHead id="location">Location</SortHead>
                <SortHead id="client">Client</SortHead>
                <SortHead id="source" className="whitespace-nowrap">Source Person</SortHead>
                <SortHead id="qty" className="whitespace-nowrap">Qty</SortHead>
                <SortHead id="budget" className="whitespace-nowrap">Approved Budget</SortHead>
                <SortHead id="type" className="whitespace-nowrap">Type of Work</SortHead>
                <SortHead id="rate" className="whitespace-nowrap">Prediction Rate</SortHead>
                {canManage && <th className="w-10" aria-label="Actions" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((e, i) => (
                <TableRow key={e.id}>
                  <TableCell className="text-center text-xs tabular-nums text-muted-foreground">{firstNo + i + 1}</TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">{e.code}</TableCell>
                  <TableCell className="whitespace-nowrap">{e.date ? formatDate(e.date) : <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="min-w-48 font-medium">{e.name}</TableCell>
                  <TableCell className="whitespace-nowrap">{dash(e.location)}</TableCell>
                  <TableCell className="max-w-44 truncate text-muted-foreground" title={e.clientName ?? undefined}>{dash(e.clientName)}</TableCell>
                  <TableCell className="whitespace-nowrap">{dash(e.sourcePerson)}</TableCell>
                  <TableCell className="whitespace-nowrap">{dash(e.qty)}</TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">{e.approvedBudget === null ? <span className="text-muted-foreground">—</span> : formatMoney(e.approvedBudget)}</TableCell>
                  <TableCell className="whitespace-nowrap">{e.workType === "other" ? `Others – ${e.workTypeOther ?? ""}` : TENDER_WORK_TYPE_LABEL[e.workType]}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {e.predictionRate === null ? <span className="text-muted-foreground">—</span> : <span className={`rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${rateTone(Number(e.predictionRate))}`}>{Number(e.predictionRate)}%</span>}
                  </TableCell>
                  {canManage && (
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${e.code}`} />}><MoreHorizontal /></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-40">
                          <DropdownMenuItem onClick={() => setDialog({ enquiry: e })}><Pencil /> Edit</DropdownMenuItem>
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
      <Pagination total={total} page={page} pageSize={pageSize} noun="enquiries" />
      <EnquiryDialog open={!!dialog} enquiry={dialog?.enquiry ?? null} onClose={() => setDialog(null)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete enquiry?"
        description={<>{deleting ? `${deleting.code} – ${deleting.name}` : ""} will be permanently deleted.</>}
        successMessage="Enquiry deleted"
        onConfirm={() => deleteEnquiryAction(deleting!.id)}
      />
    </section>
  );
}
