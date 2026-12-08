"use server";
import { asKind } from "@/lib/purchases-constants";
import { safe } from "@/server/safe-action";
import { createPurchase, deletePurchase, listProjectPurchases, setPurchasePaid, updatePurchase } from "@/server/services/purchases";

export async function listProjectPurchasesAction(projectId: string, kind?: string) {
  return safe((u) => listProjectPurchases(u, projectId, asKind(kind)), { revalidate: false });
}
export async function createPurchaseAction(projectId: string, values: unknown, kind?: string) {
  return safe((u) => createPurchase(u, projectId, values, asKind(kind)));
}
export async function updatePurchaseAction(id: string, values: unknown) {
  return safe((u) => updatePurchase(u, id, values));
}
export async function setPurchasePaidAction(id: string, paid: boolean) {
  return safe((u) => setPurchasePaid(u, id, paid === true));
}
export async function deletePurchaseAction(id: string) {
  return safe((u) => deletePurchase(u, id));
}
