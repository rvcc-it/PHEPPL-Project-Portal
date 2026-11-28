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
export function meetingLabel(i: number) {
  const n = i + 1;
  const ord = n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
  return i === 0 ? `${ord} meeting` : `${ord} meeting (follow-up)`;
}

export const TENDER_REQUIREMENTS = ["design", "drawing", "quotation_boq", "other"] as const;
export type TenderRequirement = (typeof TENDER_REQUIREMENTS)[number];
export const TENDER_REQUIREMENT_LABEL: Record<TenderRequirement, string> = {
  design: "Design",
  drawing: "Drawing",
  quotation_boq: "Quotation / BOQ",
  other: "Others",
};
