"use client";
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
import { assetSchema, type AssetInput } from "@/lib/hr-schema";
import { ASSET_CATEGORIES, ASSET_CATEGORY_LABEL, ASSET_STATUSES, ASSET_STATUS_LABEL } from "@/lib/hr-constants";
import { createAssetAction, updateAssetAction } from "@/actions/hr";
import type { Asset } from "@/server/services/assets";

export type StaffOption = { id: string; empNo: string; name: string; department: string | null };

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

export function AssetForm({ asset, staff }: { asset?: Asset; staff: StaffOption[] }) {
  const router = useRouter();
  const edit = !!asset;
  const hydrated = useHydrated();
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm<AssetInput>({
    resolver: zodResolver(assetSchema),
    defaultValues: {
      category: asset?.category ?? "vehicle", categoryOther: asset?.categoryOther ?? "", name: asset?.name ?? "", identifier: asset?.identifier ?? "",
      assignedTo: asset?.assignedTo ?? "", assignedDate: asset?.assignedDate ?? "", status: asset?.status ?? "available", remarks: asset?.remarks ?? "",
    },
  });
  const category = watch("category");
  const assigned = watch("assignedTo");

  async function onSubmit(v: AssetInput) {
    const r = edit ? await updateAssetAction(asset!.id, v) : await createAssetAction(v);
    if (!r.ok) {
      Object.entries(r.fieldErrors ?? {}).forEach(([k, m]) => setError(k as keyof AssetInput, { message: m }));
      toast.error(r.error);
      return;
    }
    toast.success(edit ? "Asset updated" : `Asset added – ${(r.data as { assetNo?: string }).assetNo ?? ""}`);
    router.push("/hr/assets");
    router.refresh();
  }

  if (!hydrated) return <FormSkeleton blocks={3} />;
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-5" noValidate>
      <Section title="Asset details" description="What the asset is and how to identify it.">
        <Field label="Asset no." htmlFor="assetNo" hint={edit ? undefined : "Generated automatically when you save (AST-001)."}>
          <Input id="assetNo" value={asset?.assetNo ?? "Auto-generated on save"} readOnly disabled className={`${ctl} font-mono`} />
        </Field>
        <Field label="Category" htmlFor="category" required error={errors.category?.message}>
          <NativeSelect id="category" className={ctl} {...register("category")}>
            {ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{ASSET_CATEGORY_LABEL[c]}</option>)}
          </NativeSelect>
        </Field>
        {category === "other" && (
          <Field label="Specify category" htmlFor="categoryOther" required error={errors.categoryOther?.message} className="sm:col-span-2">
            <Input id="categoryOther" className={ctl} placeholder="Type the kind of asset" {...register("categoryOther")} aria-invalid={!!errors.categoryOther} />
          </Field>
        )}
        <Field label="Asset name" htmlFor="name" required error={errors.name?.message} hint="e.g. Toyota Hilux, Dell Latitude 5440">
          <Input id="name" className={ctl} {...register("name")} aria-invalid={!!errors.name} />
        </Field>
        <Field label="Plate / serial number" htmlFor="identifier" error={errors.identifier?.message}>
          <Input id="identifier" className={ctl} {...register("identifier")} />
        </Field>
      </Section>

      <Section title="Assignment" description="Who is using the asset right now. Every change is recorded in the audit log.">
        <Field label="Assigned to" htmlFor="assignedTo" error={errors.assignedTo?.message}>
          <NativeSelect id="assignedTo" className={ctl} {...register("assignedTo")} aria-invalid={!!errors.assignedTo}>
            <option value="">— Not assigned —</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.empNo}{s.department ? ` · ${s.department}` : ""}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Assigned date" htmlFor="assignedDate" error={errors.assignedDate?.message}>
          <Input id="assignedDate" type="date" className={ctl} disabled={!assigned} {...register("assignedDate")} />
        </Field>
        <Field label="Status" htmlFor="status" required error={errors.status?.message}>
          <NativeSelect id="status" className={ctl} {...register("status")}>
            {ASSET_STATUSES.map((s) => <option key={s} value={s}>{ASSET_STATUS_LABEL[s]}</option>)}
          </NativeSelect>
        </Field>
        <div className="hidden sm:block" />
        <Field label="Remarks" htmlFor="remarks" className="sm:col-span-2" error={errors.remarks?.message}>
          <Textarea id="remarks" rows={4} {...register("remarks")} />
        </Field>
      </Section>

      <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-2 border-t bg-background/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <Link href="/hr/assets"><Button type="button" variant="outline">Cancel</Button></Link>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="animate-spin" /> : <Save />} {edit ? "Save changes" : "Add asset"}
        </Button>
      </div>
    </form>
  );
}
