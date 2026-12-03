import { z } from "zod";
import { ASSET_CATEGORIES, ASSET_STATUSES, STAFF_STATUSES } from "@/lib/hr-constants";

// Shared by the browser forms (React Hook Form) and the server (every action re-validates).
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date").or(z.literal(""));
const money = z.string().trim().regex(/^(\d{1,12}(\.\d{1,2})?)?$/, "Enter a valid amount (max 2 decimals)");
const today = () => new Date().toISOString().slice(0, 10);

export const staffSchema = z
  .object({
    fullName: z.string().trim().min(2, "Employee name is required").max(200),
    email: z.union([z.email("Enter a valid e-mail address").max(200), z.literal("")]),
    phone: z.string().trim().max(40),
    department: z.string().trim().max(120),
    jobTitle: z.string().trim().max(120),
    joiningDate: dateStr,
    dateOfBirth: dateStr,
    salary: money,
    otherExpenses: money,
    status: z.enum(STAFF_STATUSES),
    remarks: z.string().trim().max(2000),
  })
  .superRefine((v, ctx) => {
    if (v.dateOfBirth && v.dateOfBirth >= today()) ctx.addIssue({ code: "custom", path: ["dateOfBirth"], message: "Date of birth must be in the past" });
    if (v.dateOfBirth && v.joiningDate && v.joiningDate <= v.dateOfBirth) ctx.addIssue({ code: "custom", path: ["joiningDate"], message: "Must be after the date of birth" });
  });
export type StaffInput = z.infer<typeof staffSchema>;

export const assetSchema = z
  .object({
    category: z.enum(ASSET_CATEGORIES, "Select a category"),
    categoryOther: z.string().trim().max(120),
    name: z.string().trim().min(2, "Asset name is required").max(200),
    identifier: z.string().trim().max(120),
    assignedTo: z.union([z.uuid("Select a valid employee"), z.literal("")]),
    assignedDate: dateStr,
    status: z.enum(ASSET_STATUSES),
    remarks: z.string().trim().max(2000),
  })
  .superRefine((v, ctx) => {
    if (v.category === "other" && !v.categoryOther) ctx.addIssue({ code: "custom", path: ["categoryOther"], message: "Please specify the category" });
    if (v.assignedTo && v.status === "available") ctx.addIssue({ code: "custom", path: ["status"], message: "An asset assigned to an employee cannot be Available" });
    if (!v.assignedTo && v.status === "in_use") ctx.addIssue({ code: "custom", path: ["assignedTo"], message: "Choose the employee using this asset, or change the status" });
    if (!v.assignedTo && v.assignedDate) ctx.addIssue({ code: "custom", path: ["assignedDate"], message: "Choose an employee first" });
  });
export type AssetInput = z.infer<typeof assetSchema>;
