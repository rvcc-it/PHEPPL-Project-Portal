"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/format";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/common/form-field";
import { FormSkeleton } from "@/components/common/form-skeleton";
import { NativeSelect } from "@/components/common/native-select";
import { useHydrated } from "@/hooks/use-hydrated";
import { staffSchema, type StaffInput } from "@/lib/hr-schema";
import { STAFF_STATUSES, STAFF_STATUS_LABEL, ageFrom } from "@/lib/hr-constants";
import { createStaffAction, updateStaffAction } from "@/actions/hr";
import type { Staff } from "@/server/services/staff";

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-6 shadow-card">
      <h2 className="text-base font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      <div className="mt-5 grid gap-x-5 gap-y-5 sm:grid-cols-2">{children}</div>
    </section>
  );
}
const ctl = "h-10 text-sm";

export function StaffForm({ staff }: { staff?: Staff }) {
  const router = useRouter();
  const edit = !!staff;
  const hydrated = useHydrated();
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm<StaffInput>({
    resolver: zodResolver(staffSchema),
    defaultValues: {
      fullName: staff?.fullName ?? "", email: staff?.email ?? "", phone: staff?.phone ?? "", department: staff?.department ?? "", jobTitle: staff?.jobTitle ?? "",
      joiningDate: staff?.joiningDate ?? "", dateOfBirth: staff?.dateOfBirth ?? "", salary: staff?.salary ?? "", otherExpenses: staff?.otherExpenses ?? "", status: staff?.status ?? "active", remarks: staff?.remarks ?? "",
    },
  });
  const age = ageFrom(watch("dateOfBirth"));
  const [sal, exp] = [watch("salary"), watch("otherExpenses")];
  const total = sal || exp ? (Number(sal) || 0) + (Number(exp) || 0) : null;

  async function onSubmit(v: StaffInput) {
    const r = edit ? await updateStaffAction(staff!.id, v) : await createStaffAction(v);
    if (!r.ok) {
      Object.entries(r.fieldErrors ?? {}).forEach(([k, m]) => setError(k as keyof StaffInput, { message: m }));
      toast.error(r.error);
      return;
    }
    toast.success(edit ? "Employee updated" : `Employee added – ${(r.data as { empNo?: string }).empNo ?? ""}`);
    router.push("/hr/staff");
    router.refresh();
  }

  if (!hydrated) return <FormSkeleton blocks={3} />;
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-5" noValidate>
      <Section title="Employee details" description="Basic identity and contact information.">
        <Field label="Employee no." htmlFor="empNo" hint={edit ? undefined : "Generated automatically when you save (PHEPPL-001)."}>
          <Input id="empNo" value={staff?.empNo ?? "Auto-generated on save"} readOnly disabled className={`${ctl} font-mono`} />
        </Field>
        <Field label="Employee name" htmlFor="fullName" required error={errors.fullName?.message}>
          <Input id="fullName" className={ctl} {...register("fullName")} aria-invalid={!!errors.fullName} />
        </Field>
        <Field label="Mail ID" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" className={ctl} placeholder="name@company.com" {...register("email")} aria-invalid={!!errors.email} />
        </Field>
        <Field label="Phone" htmlFor="phone" error={errors.phone?.message}>
          <Input id="phone" className={ctl} {...register("phone")} />
        </Field>
        <Field label="Date of birth" htmlFor="dateOfBirth" error={errors.dateOfBirth?.message}>
          <Input id="dateOfBirth" type="date" className={ctl} {...register("dateOfBirth")} aria-invalid={!!errors.dateOfBirth} />
        </Field>
        <Field label="Age" htmlFor="age" hint="Calculated from the date of birth.">
          <Input id="age" value={age === null ? "—" : `${age} years`} readOnly disabled className={ctl} />
        </Field>
      </Section>

      <Section title="Employment">
        <Field label="Department" htmlFor="department" error={errors.department?.message}>
          <Input id="department" className={ctl} placeholder="e.g. Design, Production, Marketing" {...register("department")} />
        </Field>
        <Field label="Designation" htmlFor="jobTitle" error={errors.jobTitle?.message}>
          <Input id="jobTitle" className={ctl} {...register("jobTitle")} />
        </Field>
        <Field label="Joining date" htmlFor="joiningDate" error={errors.joiningDate?.message}>
          <Input id="joiningDate" type="date" className={ctl} {...register("joiningDate")} aria-invalid={!!errors.joiningDate} />
        </Field>
        <Field label="Salary (INR)" htmlFor="salary" error={errors.salary?.message}>
          <Input id="salary" inputMode="decimal" className={ctl} placeholder="0.00" {...register("salary")} aria-invalid={!!errors.salary} />
        </Field>
        <Field label="Other expenses (INR)" htmlFor="otherExpenses" error={errors.otherExpenses?.message}>
          <Input id="otherExpenses" inputMode="decimal" className={ctl} placeholder="0.00" {...register("otherExpenses")} aria-invalid={!!errors.otherExpenses} />
        </Field>
        <Field label="Total (INR)" htmlFor="total" hint="Salary + other expenses.">
          <Input id="total" value={total === null ? "—" : formatMoney(total)} readOnly disabled className={ctl} />
        </Field>
        <Field label="Status" htmlFor="status" required error={errors.status?.message}>
          <NativeSelect id="status" className={ctl} {...register("status")}>
            {STAFF_STATUSES.map((s) => <option key={s} value={s}>{STAFF_STATUS_LABEL[s]}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Remarks" htmlFor="remarks" className="sm:col-span-2" error={errors.remarks?.message}>
          <Textarea id="remarks" rows={4} {...register("remarks")} />
        </Field>
      </Section>

      <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-2 border-t bg-background/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <Link href="/hr/staff"><Button type="button" variant="outline">Cancel</Button></Link>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="animate-spin" /> : <Save />} {edit ? "Save changes" : "Add employee"}
        </Button>
      </div>
    </form>
  );
}
