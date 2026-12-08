// Marketing & Tender register: option lists, labels and badge colours (shared by the browser and the server).
export const TENDER_WORK_TYPES = ["civil_pmc", "design", "design_fab_erection", "fab_erection", "other"] as const;
export type TenderWorkType = (typeof TENDER_WORK_TYPES)[number];
export const TENDER_WORK_TYPE_LABEL: Record<TenderWorkType, string> = {
  civil_pmc: "Civil PMC Work",
  design: "Design",
  design_fab_erection: "Design, Fabrication & Erection",
  fab_erection: "Fabrication & Erection",
  other: "Others",
};

export const TENDER_STATUSES = ["new_lead", "in_discussion", "proposal_submitted", "negotiation", "won", "lost", "on_hold"] as const;
export type TenderStatus = (typeof TENDER_STATUSES)[number];
export const TENDER_STATUS_LABEL: Record<TenderStatus, string> = {
  new_lead: "New Lead",
  in_discussion: "In Discussion",
  proposal_submitted: "Proposal Submitted",
  negotiation: "Negotiation",
  won: "Won",
  lost: "Lost",
  on_hold: "On Hold",
};
export const TENDER_STATUS_BADGE: Record<TenderStatus, string> = {
  new_lead: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-300",
  in_discussion: "bg-sky-500/10 text-sky-600 dark:text-sky-300",
  proposal_submitted: "bg-violet-500/10 text-violet-600 dark:text-violet-300",
  negotiation: "bg-amber-500/10 text-amber-600 dark:text-amber-300",
  won: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
  lost: "bg-red-500/10 text-red-600 dark:text-red-300",
  on_hold: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
};

export const MAX_TENDER_MEETINGS = 10;
const ordinal = (i: number) => (i === 0 ? "1st" : i === 1 ? "2nd" : i === 2 ? "3rd" : `${i + 1}th`);
export function meetingLabel(i: number) {
  return i === 0 ? `${ordinal(i)} meeting` : `${ordinal(i)} meeting (follow-up)`;
}
/** Short column headings for the list: "1st meeting date" / "1st quotation amt". */
export const meetingDateHeading = (i: number) => `${ordinal(i)} Meeting Date`;
export const quotationHeading = (i: number) => `${ordinal(i)} Quotation Amt`;
export const quotationLabel = (i: number) => `${ordinal(i)} quotation amount (INR)`;

export const TENDER_REQUIREMENTS = ["design", "drawing", "quotation_boq", "other"] as const;
export type TenderRequirement = (typeof TENDER_REQUIREMENTS)[number];
export const TENDER_REQUIREMENT_LABEL: Record<TenderRequirement, string> = {
  design: "Design",
  drawing: "Drawing",
  quotation_boq: "Quotation / BOQ",
  other: "Others",
};

// ---- Departments: every record starts with Design; Marketing decides when it goes to Production ----
export type Department = "design" | "production";
export const DEPARTMENT_LABEL: Record<Department, string> = { design: "Design Department", production: "Production Department" };

/** Who holds a record right now. */
export const HOLDERS = ["marketing", "design", "production"] as const;
export type Holder = (typeof HOLDERS)[number];
export const HOLDER_LABEL: Record<Holder, string> = { marketing: "Marketing & Tender", design: "Design", production: "Production" };
export const HOLDER_BADGE: Record<Holder, string> = {
  marketing: "bg-blue-500/10 text-blue-600 dark:text-blue-300",
  design: "bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-300",
  production: "bg-orange-500/10 text-orange-600 dark:text-orange-300",
};

// ---- Approval stages: one per meeting (1st Design Approval, 2nd Design Approval, ...) ----
export const STAGE_STATUSES = ["pending", "in_progress", "submitted", "changes_requested"] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number];
export const STAGE_STATUS_LABEL: Record<StageStatus, string> = {
  pending: "Pending", in_progress: "In Progress", submitted: "Submitted", changes_requested: "Changes Requested",
};
/** "Tasks done" checklist of a stage (any combination). */
export const STAGE_PROGRESS = [0, 25, 50, 75, 100] as const;
export const STAGE_TASKS =["dwg_pdf", "design", "boq"] as const;
export type StageTask = (typeof STAGE_TASKS)[number];
export const STAGE_TASK_LABEL: Record<StageTask, string> = { dwg_pdf: "DWG & PDF", design: "Design", boq: "BOQ" };
export const STAGE_STATUS_BADGE: Record<StageStatus, string> = {
  pending: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
  in_progress: "bg-sky-500/10 text-sky-600 dark:text-sky-300",
  submitted: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
  changes_requested: "bg-amber-500/10 text-amber-600 dark:text-amber-300",
};
/** Number of approval stages of a record: one per meeting, and at least one (the initial review). */
export const stageCount = (meetings: number) => Math.max(1, meetings);
export const stageHeading = (_dept: Department, i: number) => `${ordinal(i)} Action`;

// ---- Files attached to a record ----
export const MAX_TENDER_FILE_BYTES = 4 * 1024 * 1024; // 4 MB: stays under the request-size limit of most hosts (Vercel: 4.5 MB)
export const TENDER_FILE_EXTENSIONS = ["pdf", "dwg", "dxf", "png", "jpg", "jpeg", "doc", "docx", "xls", "xlsx", "zip"] as const;
export const TENDER_FILE_ACCEPT = TENDER_FILE_EXTENSIONS.map((e) => `.${e}`).join(",");

/** Contract value = the latest (finalised) quotation amount; empty when no quotation has been entered. */
export function contractValue(amounts: readonly string[], meetings: number): number | null {
  for (let i = Math.min(amounts.length, meetings) - 1; i >= 0; i--) {
    const a = amounts[i];
    if (a !== "" && a !== undefined && a !== null && Number(a) > 0) return Number(a);
  }
  return null;
}
/** Expected project cost = contract value less the profit margin (%); null when either is missing. */
export function expectedCostFrom(contract: number | null, margin: string | number | null | undefined): number | null {
  if (contract === null || margin === null || margin === undefined || margin === "" || Number.isNaN(Number(margin))) return null;
  return Math.round(contract * (1 - Number(margin) / 100) * 100) / 100;
}
export const formatMargin = (m: string | number | null | undefined) => (m === null || m === undefined || m === "" ? "—" : `${Number(m).toFixed(Number(m) % 1 === 0 ? 0 : 2)}%`);

/** A profit margin below this (%) needs management approval before the record can be marked Won. */
export const MIN_PROFIT_MARGIN = 20;
export const needsApproval = (margin: string | number | null | undefined) =>
  margin !== null && margin !== undefined && margin !== "" && !Number.isNaN(Number(margin)) && Number(margin) < MIN_PROFIT_MARGIN;
export const APPROVAL_STATUSES = ["pending", "approved", "rejected"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];
export const APPROVAL_LABEL: Record<ApprovalStatus, string> = { pending: "Approval pending", approved: "Approved", rejected: "Rejected" };
export const APPROVAL_BADGE: Record<ApprovalStatus, string> = {
  pending: "bg-amber-500/10 text-amber-600 dark:text-amber-300",
  approved: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
  rejected: "bg-red-500/10 text-red-600 dark:text-red-300",
};

/** Colour of a prediction rate (chance of winning, %): green = likely, amber = maybe, red = unlikely. */
export const rateTone = (r: number) => (r >= 70 ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300" : r >= 40 ? "bg-amber-500/10 text-amber-600 dark:text-amber-300" : "bg-red-500/10 text-red-600 dark:text-red-300");
