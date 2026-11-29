"use server";
import { safe } from "@/server/safe-action";
import { deleteFile, listFiles } from "@/server/services/departments";

export async function deleteTenderFileAction(fileId: string) {
  return safe((u) => deleteFile(u, fileId));
}
export async function listTenderFilesAction(tenderId: string) {
  return safe((u) => listFiles(u, tenderId));
}
