"use server";
import { safe } from "@/server/safe-action";
import { createEnquiry, deleteEnquiry, updateEnquiry } from "@/server/services/enquiries";

export async function createEnquiryAction(values: unknown) {
  return safe((u) => createEnquiry(u, values));
}
export async function updateEnquiryAction(id: string, values: unknown) {
  return safe((u) => updateEnquiry(u, id, values));
}
export async function deleteEnquiryAction(id: string) {
  return safe((u) => deleteEnquiry(u, id));
}
