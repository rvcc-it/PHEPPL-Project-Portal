"use server";
import { safe } from "@/server/safe-action";
import { addLink, deleteLink, handoffRecord, listLinks, setStage } from "@/server/services/departments";
import type { Department } from "@/lib/tender-constants";

export async function listTenderLinksAction(tenderId: string, dept: Department) {
  return safe((u) => listLinks(u, tenderId, dept === "production" ? "production" : "design"), { revalidate: false });
}
export async function addTenderLinkAction(tenderId: string, dept: Department, title: string, url: string) {
  return safe((u) => addLink(u, tenderId, dept === "production" ? "production" : "design", { title, url }));
}
export async function deleteTenderLinkAction(linkId: string) {
  return safe((u) => deleteLink(u, linkId));
}
/** Design / Production: set the status and remarks of one approval stage (stage 1 = first meeting). */
export async function setStageAction(tenderId: string, dept: Department, stageNo: number, status: string, remarks: string, tasks: string[] = [], progress?: number) {
  return safe((u) => setStage(u, tenderId, dept === "production" ? "production" : "design", stageNo, { status, remarks, tasks, progress }));
}
/** Pass a record to another department (Marketing) or back to Marketing (Design / Production). */
export async function handoffAction(tenderId: string, to: string) {
  return safe((u) => handoffRecord(u, tenderId, to));
}
