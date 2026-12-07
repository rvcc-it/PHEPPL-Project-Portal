"use server";
import { safe } from "@/server/safe-action";
import { createPurchase, deletePurchase, listProjectPurchases, updatePurchase } from "@/server/services/purchases";

export async function listProjectPurchasesAction(projectId: string) {
  return safe((u) => listProjectPurchases(u, projectId), { revalidate: false });
}
export async function createPurchaseAction(projectId: string, values: unknown) {
  return safe((u) => createPurchase(u, projectId, values));
}
export async function updatePurchaseAction(id: string, values: unknown) {
  return safe((u) => updatePurchase(u, id, values));
}
export async function deletePurchaseAction(id: string) {
  return safe((u) => deletePurchase(u, id));
}
