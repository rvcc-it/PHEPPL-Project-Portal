"use server";
import { safe } from "@/server/safe-action";
import { createTender, decideApproval, deleteTender, updateTender } from "@/server/services/tenders";

export async function createTenderAction(values: unknown) {
  return safe((u) => createTender(u, values));
}
export async function updateTenderAction(id: string, values: unknown) {
  return safe((u) => updateTender(u, id, values));
}
export async function deleteTenderAction(id: string) {
  return safe((u) => deleteTender(u, id));
}
export async function decideApprovalAction(id: string, decision: string, remarks: string) {
  return safe((u) => decideApproval(u, id, decision, remarks));
}
