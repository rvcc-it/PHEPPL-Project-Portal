"use server";
import { safe } from "@/server/safe-action";
import { createStaff, deleteStaff, updateStaff } from "@/server/services/staff";
import { createAsset, deleteAsset, updateAsset } from "@/server/services/assets";

export async function createStaffAction(values: unknown) {
  return safe((u) => createStaff(u, values));
}
export async function updateStaffAction(id: string, values: unknown) {
  return safe((u) => updateStaff(u, id, values));
}
export async function deleteStaffAction(id: string) {
  return safe((u) => deleteStaff(u, id));
}
export async function createAssetAction(values: unknown) {
  return safe((u) => createAsset(u, values));
}
export async function updateAssetAction(id: string, values: unknown) {
  return safe((u) => updateAsset(u, id, values));
}
export async function deleteAssetAction(id: string) {
  return safe((u) => deleteAsset(u, id));
}
