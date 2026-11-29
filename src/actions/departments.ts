"use server";
import { revalidatePath } from "next/cache";
import { safe } from "@/server/safe-action";
import { deleteFile, listFiles } from "@/server/services/departments";
import { changeTenderStatusForDepartment } from "@/server/services/tenders";

export async function deleteTenderFileAction(fileId: string) {
  return safe((u) => deleteFile(u, fileId));
}
export async function listTenderFilesAction(tenderId: string) {
  return safe((u) => listFiles(u, tenderId));
}
export async function changeDepartmentStatusAction(tenderId: string, status: string) {
  const r = await safe((u) => changeTenderStatusForDepartment(u, tenderId, status));
  if (r.ok) for (const p of ["/design", "/production", "/marketing", "/projects"]) revalidatePath(p);
  return r;
}
