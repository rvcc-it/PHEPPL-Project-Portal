import { z } from "zod";
import { TENDER_WORK_TYPES } from "@/lib/tender-constants";

// Shared by the browser form (React Hook Form) and the server (every action re-validates).
export const enquirySchema = z
  .object({
    enquiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date").or(z.literal("")),
    name: z.string().trim().min(2, "Tender name is required").max(200),
    location: z.string().trim().max(120),
    clientName: z.string().trim().max(200),
    sourcePerson: z.string().trim().max(200),
    workType: z.enum(TENDER_WORK_TYPES, "Select a type of work"),
    workTypeOther: z.string().trim().max(120),
    qty: z.string().trim().max(100),
    approvedBudget: z.string().trim().regex(/^(\d{1,12}(\.\d{1,2})?)?$/, "Enter a valid amount (max 2 decimals)"),
    predictionRate: z.string().trim().regex(/^(\d{1,3}(\.\d{1,2})?)?$/, "Enter a percentage (max 2 decimals)"),
  })
  .superRefine((v, ctx) => {
    if (v.workType === "other" && !v.workTypeOther) ctx.addIssue({ code: "custom", path: ["workTypeOther"], message: "Please specify the type of work" });
    if (v.predictionRate && Number(v.predictionRate) > 100) ctx.addIssue({ code: "custom", path: ["predictionRate"], message: "Must be between 0 and 100" });
  });
export type EnquiryInput = z.infer<typeof enquirySchema>;
