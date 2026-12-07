"use client";
import { Fragment } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/common/form-field";
import { FormSkeleton } from "@/components/common/form-skeleton";
import { NativeSelect } from "@/components/common/native-select";
import { useHydrated } from "@/hooks/use-hydrated";
import { tenderSchema, type TenderInput } from "@/lib/tender-schema";
import {
  MAX_TENDER_MEETINGS, TENDER_REQUIREMENTS, TENDER_REQUIREMENT_LABEL, TENDER_STATUSES, TENDER_STATUS_LABEL, TENDER_WORK_TYPES, TENDER_WORK_TYPE_LABEL, APPROVAL_BADGE, APPROVAL_LABEL, MIN_PROFIT_MARGIN, contractValue, expectedCostFrom, meetingLabel, needsApproval, quotationLabel,
} from "@/lib/tender-constants";
import { formatMoney } from "@/lib/format";
import { createTenderAction, updateTenderAction } from "@/actions/tenders";
import type { Tender } from "@/server/services/tenders";

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-6 shadow-card">
      <h2 className="text-base font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      <div className="mt-5 grid gap-x-5 gap-y-5 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function defaultsFor(t?: Tender): TenderInput {
  const count = Math.max(1, t?.meetingsCount ?? 1); // at least one meeting
  return {
    name: t?.name ?? "",
    location: t?.location ?? "",
    clientName: t?.clientName ?? "",
    sourcePerson: t?.sourcePerson ?? "",
    workType: t?.workType ?? "civil_pmc",
    workTypeOther: t?.workTypeOther ?? "",
    clientRequirement: t?.clientRequirement ?? "design",
    clientRequirementOther: t?.clientRequirementOther ?? "",
    quotationRefNo: t?.quotationRefNo ?? "",
    startDate: t?.startDate ?? "",
    meetingsCount: count,
    meetingDates: Array.from({ length: count }, (_, i) => t?.meetingDates[i] ?? ""),
    meetingAmounts: Array.from({ length: count }, (_, i) => (t?.meetingAmounts[i] ? String(Number(t.meetingAmounts[i])) : "")),
    finalisedDate: t?.finalisedDate ?? "",
    status: t?.status ?? "new_lead",
    remarks: t?.remarks ?? "",
    actionNeeded: t?.actionNeeded ?? "",
    profitMargin: t?.profitMargin ?? "",
  };
}

// roomier controls than the default compact size, matching the project edit page
const ctl = "h-10 text-sm";

export function TenderForm({ tender }: { tender?: Tender }) {
  const router = useRouter();
  const edit = !!tender;
  const hydrated = useHydrated();
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm<TenderInput>({
    resolver: zodResolver(tenderSchema),
    defaultValues: defaultsFor(tender),
  });
  const workType = watch("workType");
  const requirement = watch("clientRequirement");
  const rawCount = watch("meetingsCount");
  const count = Number.isInteger(rawCount) ? Math.min(Math.max(rawCount, 1), MAX_TENDER_MEETINGS) : 1;
  const contract = contractValue(watch("meetingAmounts") ?? [], count);
  const marginValue = watch("profitMargin");
  const cost = expectedCostFrom(contract, marginValue);
  const lowMargin = needsApproval(marginValue);
  const marginChanged = (tender?.profitMargin ?? "") !== (marginValue === "" ? "" : String(Number(marginValue))) || Number(tender?.expectedCost ?? 0) !== Number(cost ?? 0);

  async function onSubmit(v: TenderInput) {
    const r = edit ? await updateTenderAction(tender!.id, v) : await createTenderAction(v);
    if (!r.ok) {
      Object.entries(r.fieldErrors ?? {}).forEach(([k, m]) => setError(k as keyof TenderInput, { message: m }));
      toast.error(r.error);
      return;
    }
    const made = (r.data as { code?: string; projectCode?: string | null });
    toast.success(`${edit ? "Record updated" : `Record created – ${made.code ?? ""}`}${made.projectCode ? ` · project ${made.projectCode} created` : ""}`);
    router.push("/marketing");
    router.refresh();
  }

  if (!hydrated) return <FormSkeleton blocks={4} />;
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-5" noValidate>
      <Section title="Lead identity" description="Who the lead is and where it came from.">
        <Field label="Project code" htmlFor="code" hint={edit ? undefined : "Generated automatically when you save (PHEPPL-YY-001)."}>
          <Input id="code" value={tender?.code ?? "Auto-generated on save"} readOnly disabled className={`${ctl} font-mono`} />
        </Field>
        <Field label="Project name" htmlFor="name" required error={errors.name?.message}>
          <Input id="name" className={ctl} {...register("name")} aria-invalid={!!errors.name} />
        </Field>
        <Field label="Client" htmlFor="clientName" error={errors.clientName?.message}>
          <Input id="clientName" className={ctl} {...register("clientName")} />
        </Field>
        <Field label="Location" htmlFor="location" error={errors.location?.message}>
          <Input id="location" className={ctl} placeholder="e.g. Riyadh" {...register("location")} />
        </Field>
        <Field label="Project source person" htmlFor="sourcePerson" error={errors.sourcePerson?.message} hint="The person who brought in or referred this lead.">
          <Input id="sourcePerson" className={ctl} {...register("sourcePerson")} />
        </Field>
      </Section>

      <Section title="Scope & value" description="What the client needs and the expected size of the job.">
        <Field label="Type of work" htmlFor="workType" required error={errors.workType?.message}>
          <NativeSelect id="workType" className={ctl} {...register("workType")}>
            {TENDER_WORK_TYPES.map((w) => <option key={w} value={w}>{TENDER_WORK_TYPE_LABEL[w]}</option>)}
          </NativeSelect>
        </Field>
        {workType === "other" ? (
          <Field label="Specify type of work" htmlFor="workTypeOther" required error={errors.workTypeOther?.message}>
            <Input id="workTypeOther" className={ctl} placeholder="Type the kind of work" {...register("workTypeOther")} aria-invalid={!!errors.workTypeOther} />
          </Field>
        ) : <div className="hidden sm:block" />}
        <Field label="Client requirement" htmlFor="clientRequirement" required error={errors.clientRequirement?.message}>
          <NativeSelect id="clientRequirement" className={ctl} {...register("clientRequirement")}>
            {TENDER_REQUIREMENTS.map((r) => <option key={r} value={r}>{TENDER_REQUIREMENT_LABEL[r]}</option>)}
          </NativeSelect>
        </Field>
        {requirement === "other" ? (
          <Field label="Specify client requirement" htmlFor="clientRequirementOther" required error={errors.clientRequirementOther?.message}>
            <Input id="clientRequirementOther" className={ctl} placeholder="Type the requirement" {...register("clientRequirementOther")} aria-invalid={!!errors.clientRequirementOther} />
          </Field>
        ) : <div className="hidden sm:block" />}
        <Field label="Quotation ref no" htmlFor="quotationRefNo" error={errors.quotationRefNo?.message}>
          <Input id="quotationRefNo" className={ctl} placeholder="e.g. PHEPPL/QTN/26/001" {...register("quotationRefNo")} />
        </Field>
      </Section>

      <Section title="Meetings & timeline" description="Set the number of meetings and a date and quotation amount appear for each one.">
        <Field label="Start date" htmlFor="startDate" error={errors.startDate?.message}>
          <Input id="startDate" type="date" className={ctl} {...register("startDate")} />
        </Field>
        <Field label="No. of meetings" htmlFor="meetingsCount" error={errors.meetingsCount?.message} hint={`1 – ${MAX_TENDER_MEETINGS}`}>
          <Input id="meetingsCount" type="number" min={1} max={MAX_TENDER_MEETINGS} className={ctl} {...register("meetingsCount", { valueAsNumber: true })} aria-invalid={!!errors.meetingsCount} />
        </Field>
        {Array.from({ length: count }, (_, i) => (
          <Fragment key={i}>
            <Field label={`${meetingLabel(i)} – date`} htmlFor={`meeting-${i}`} error={errors.meetingDates?.[i]?.message}>
              <Input id={`meeting-${i}`} type="date" className={ctl} {...register(`meetingDates.${i}` as const)} />
            </Field>
            <Field label={quotationLabel(i)} htmlFor={`quotation-${i}`} error={errors.meetingAmounts?.[i]?.message}>
              <Input id={`quotation-${i}`} className={ctl} inputMode="decimal" placeholder="0.00" {...register(`meetingAmounts.${i}` as const)} aria-invalid={!!errors.meetingAmounts?.[i]} />
            </Field>
          </Fragment>
        ))}
        <Field label="Finalised date" htmlFor="finalisedDate" error={errors.finalisedDate?.message}>
          <Input id="finalisedDate" type="date" className={ctl} {...register("finalisedDate")} />
        </Field>
        <Field label="Contract value (INR)" htmlFor="contractValue" hint="The latest quotation amount.">
          <Input id="contractValue" value={contract === null ? "—" : formatMoney(contract)} readOnly disabled className={ctl} />
        </Field>
        <Field label="Profit margin (%)" htmlFor="profitMargin" error={errors.profitMargin?.message} hint="Enter the expected profit as a percentage of the contract value.">
          <Input id="profitMargin" className={ctl} inputMode="decimal" placeholder="e.g. 12.5" {...register("profitMargin")} aria-invalid={!!errors.profitMargin} />
        </Field>
        <Field label="Exp. project cost (INR)" htmlFor="expectedCost" hint="Calculated: Contract value − profit margin.">
          <Input id="expectedCost" value={cost === null ? "—" : formatMoney(cost)} readOnly disabled className={ctl} />
        </Field>
        {lowMargin && (
          <div role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm sm:col-span-2">
            <p className="font-medium">Management approval required</p>
            <p className="mt-0.5 text-muted-foreground">The profit margin is below {MIN_PROFIT_MARGIN}%. When you save, the record is sent to management for approval, and it can only be marked Won once it is approved.</p>
            {tender?.approvalStatus && !marginChanged && (
              <p className="mt-2">Current status: <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${APPROVAL_BADGE[tender.approvalStatus]}`}>{APPROVAL_LABEL[tender.approvalStatus]}</span>{tender.approvalBy ? <span className="ml-2 text-xs text-muted-foreground">by {tender.approvalBy}</span> : null}{tender.approvalRemarks ? <span className="mt-1 block whitespace-pre-wrap text-xs text-muted-foreground">{tender.approvalRemarks}</span> : null}</p>
            )}
          </div>
        )}
      </Section>

      <Section title="Status & follow-up">
        <Field label="Status" htmlFor="status" required error={errors.status?.message} hint={edit && tender?.projectId ? "A project has already been created from this record." : "Marking a record Won creates its project automatically (client and location are required)."}>
          <NativeSelect id="status" className={ctl} {...register("status")}>
            {TENDER_STATUSES.map((s) => <option key={s} value={s}>{TENDER_STATUS_LABEL[s]}</option>)}
          </NativeSelect>
        </Field>
        <div className="hidden sm:block" />
        <Field label="Remarks" htmlFor="remarks" className="sm:col-span-2" error={errors.remarks?.message}>
          <Textarea id="remarks" rows={4} {...register("remarks")} />
        </Field>
        <Field label="Action needed" htmlFor="actionNeeded" className="sm:col-span-2" error={errors.actionNeeded?.message}>
          <Textarea id="actionNeeded" rows={4} {...register("actionNeeded")} />
        </Field>
      </Section>

      <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-2 border-t bg-background/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <Link href="/marketing"><Button type="button" variant="outline">Cancel</Button></Link>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="animate-spin" /> : <Save />} {edit ? "Save changes" : "Create record"}
        </Button>
      </div>
    </form>
  );
}
