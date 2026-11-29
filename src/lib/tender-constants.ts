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
export const quotationLabel = (i: number) => `${ordinal(i)} quotation amount (SAR)`;

export const TENDER_REQUIREMENTS = ["design", "drawing", "quotation_boq", "other"] as const;
export type TenderRequirement = (typeof TENDER_REQUIREMENTS)[number];
export const TENDER_REQUIREMENT_LABEL: Record<TenderRequirement, string> = {
  design: "Design",
  drawing: "Drawing",
  quotation_boq: "Quotation / BOQ",
  other: "Others",
};

// ---- Departments: which department handles a record is decided by its type of work (change it here only) ----
export type Department = "design" | "production";
export const DESIGN_WORK_TYPES: readonly TenderWorkType[] = ["design", "fab_erection", "design_fab_erection"];
export const PRODUCTION_WORK_TYPES: readonly TenderWorkType[] = ["civil_pmc", "other"];
export const departmentOf = (w: TenderWorkType): Department => (DESIGN_WORK_TYPES.includes(w) ? "design" : "production");
export const DEPARTMENT_LABEL: Record<Department, string> = { design: "Design Department", production: "Production Department" };

// ---- Files attached to a record ----
export const MAX_TENDER_FILE_BYTES = 4 * 1024 * 1024; // 4 MB: stays under the request-size limit of most hosts (Vercel: 4.5 MB)
export const TENDER_FILE_EXTENSIONS = ["pdf", "dwg", "dxf", "png", "jpg", "jpeg", "doc", "docx", "xls", "xlsx", "zip"] as const;
export const TENDER_FILE_ACCEPT = TENDER_FILE_EXTENSIONS.map((e) => `.${e}`).join(",");
