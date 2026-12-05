import { z } from "zod";
import { EXPENSE_CATEGORIES } from "@/lib/accounts-constants";

// Shared by the browser form (React Hook Form) and the server (every action re-validates).
export const expenseSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose the month"),
  category: z.enum(EXPENSE_CATEGORIES, "Select a category"),
  description: z.string().trim().max(500),
  amount: z.string().trim().regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter a valid amount (max 2 decimals)").refine((v) => Number(v) > 0, "Amount must be greater than 0"),
});
export type ExpenseInput = z.infer<typeof expenseSchema>;
