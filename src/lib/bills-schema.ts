import { z } from "zod";

// Shared by the browser form (React Hook Form) and the server (every action re-validates).
export const BILL_KINDS = ["advance", "bill"] as const;
export type BillKind = (typeof BILL_KINDS)[number];
export const billSchema = z.object({
  billDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date").or(z.literal("")),
  amount: z.string().trim().regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter a valid amount (max 2 decimals)").refine((v) => Number(v) > 0, "Amount must be greater than 0"),
  remarks: z.string().trim().max(1000),
});
export type BillInput = z.infer<typeof billSchema>;

/** 1 -> "Billing 1" */
export const billHeading = (no: number) => `Billing ${no}`;
export const MAX_BILLS_PER_PROJECT = 50;
export const asBillKind = (k: unknown): BillKind => (k === "advance" ? "advance" : "bill");
