import { z } from "zod";
import { PURCHASE_STATUSES } from "@/lib/purchases-constants";

// Shared by the browser form (React Hook Form) and the server (every action re-validates).
export const purchaseSchema = z.object({
  purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date").or(z.literal("")),
  supplier: z.string().trim().max(200),
  description: z.string().trim().min(2, "Describe what was purchased").max(500),
  amount: z.string().trim().regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter a valid amount (max 2 decimals)").refine((v) => Number(v) > 0, "Amount must be greater than 0"),
  additionalCost: z.string().trim().regex(/^(\d{1,12}(\.\d{1,2})?)?$/, "Enter a valid amount (max 2 decimals)"),
  status: z.enum(PURCHASE_STATUSES, "Select a status"),
  remarks: z.string().trim().max(1000),
});
export type PurchaseInput = z.infer<typeof purchaseSchema>;
