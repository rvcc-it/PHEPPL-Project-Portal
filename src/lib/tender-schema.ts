import { z } from "zod";
import { TENDER_WORK_TYPES, TENDER_REQUIREMENTS, TENDER_STATUSES, MAX_TENDER_MEETINGS } from "@/lib/tender-constants";

// Shared by the browser form (React Hook Form) and the server (every action re-validates).
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date").or(z.literal(""));

export const tenderSchema = z
  .object({
    name: z.string().trim().min(2, "Project name is required").max(200),
    location: z.string().trim().max(120),
    clientName: z.string().trim().max(200),
    sourcePerson: z.string().trim().max(200),
    workType: z.enum(TENDER_WORK_TYPES, "Select a type of work"),
    workTypeOther: z.string().trim().max(120),
    clientRequirement: z.enum(TENDER_REQUIREMENTS, "Select the client requirement"),
    clientRequirementOther: z.string().trim().max(120),
    quotationRefNo: z.string().trim().max(100),
    startDate: dateStr,
    meetingsCount: z.number("Enter a number").int("Whole numbers only").min(1, "At least 1 meeting").max(MAX_TENDER_MEETINGS, `Maximum ${MAX_TENDER_MEETINGS}`),
    meetingDates: z.array(dateStr).max(MAX_TENDER_MEETINGS),
    meetingAmounts: z.array(z.string().trim().regex(/^(\d{1,13}(\.\d{1,2})?)?$/, "Enter a valid amount (max 2 decimals)")).max(MAX_TENDER_MEETINGS),
    finalisedDate: dateStr,
    status: z.enum(TENDER_STATUSES),
    remarks: z.string().trim().max(2000),
    actionNeeded: z.string().trim().max(2000),
    profitMargin: z.string().trim().regex(/^(-?\d{1,3}(\.\d{1,2})?)?$/, "Enter a percentage (max 2 decimals)"),
  })
  .superRefine((v, ctx) => {
    if (v.workType === "other" && !v.workTypeOther) ctx.addIssue({ code: "custom", path: ["workTypeOther"], message: "Please specify the type of work" });
    if (v.clientRequirement === "other" && !v.clientRequirementOther) ctx.addIssue({ code: "custom", path: ["clientRequirementOther"], message: "Please specify the client requirement" });
    if (v.status === "won") {
      if (v.clientName.length < 2) ctx.addIssue({ code: "custom", path: ["clientName"], message: "Client is required before a record can be marked Won" });
      if (v.location.length < 2) ctx.addIssue({ code: "custom", path: ["location"], message: "Location is required before a record can be marked Won" });
    }
    if (v.profitMargin && Math.abs(Number(v.profitMargin)) > 100) ctx.addIssue({ code: "custom", path: ["profitMargin"], message: "Must be between -100 and 100" });
    if (v.finalisedDate && v.startDate && v.finalisedDate < v.startDate)
      ctx.addIssue({ code: "custom", path: ["finalisedDate"], message: "Must be on or after the start date" });
  });
export type TenderInput = z.infer<typeof tenderSchema>;
