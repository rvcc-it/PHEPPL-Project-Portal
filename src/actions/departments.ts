"use server";
import { safe } from "@/server/safe-action";
import { deleteFile, handoffRecord, listFiles, setStage } from "@/server/services/departments";
import type { Department } from "@/lib/tender-constants";

export async function deleteTenderFileAction(fileId: string) {
  return safe((u) => deleteFile(u, fileId));
}
export async function listTenderFilesAction(tenderId: string, dept: Department) {
  return safe((u) => listFiles(u, tenderId, dept === "production" ? "production" : "design"), { revalidate: false });
}
/** Design / Production: set the status and remarks of one approval stage (stage 1 = first meeting). */
export async function setStageAction(tenderId: string, dept: Department, stageNo: number, status: string, remarks: string, tasks: string[] = []) {
  return safe((u) => setStage(u, tenderId, dept === "production" ? "production" : "design", stageNo, { status, remarks, tasks }));
}
/** Pass a record to another department (Marketing) or back to Marketing (Design / Production). */
export async function handoffAction(tenderId: string, to: string) {
  return safe((u) => handoffRecord(u, tenderId, to));
}
