"use server";
import { asBillKind } from "@/lib/bills-schema";
import { safe } from "@/server/safe-action";
import { createBill, deleteBill, listProjectBills, updateBill } from "@/server/services/bills";

export async function listProjectBillsAction(projectId: string) {
  return safe((u) => listProjectBills(u, projectId), { revalidate: false });
}
export async function createBillAction(projectId: string, values: unknown, kind?: string) {
  return safe((u) => createBill(u, projectId, values, asBillKind(kind)));
}
export async function updateBillAction(id: string, values: unknown) {
  return safe((u) => updateBill(u, id, values));
}
export async function deleteBillAction(id: string) {
  return safe((u) => deleteBill(u, id));
}
