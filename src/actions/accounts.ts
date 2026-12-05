"use server";
import { safe } from "@/server/safe-action";
import { createExpense, deleteExpense, updateExpense } from "@/server/services/expenses";

export async function createExpenseAction(values: unknown) {
  return safe((u) => createExpense(u, values));
}
export async function updateExpenseAction(id: string, values: unknown) {
  return safe((u) => updateExpense(u, id, values));
}
export async function deleteExpenseAction(id: string) {
  return safe((u) => deleteExpense(u, id));
}
