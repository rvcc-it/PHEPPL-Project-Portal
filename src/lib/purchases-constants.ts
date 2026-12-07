// Purchases: statuses, labels and small helpers (shared by the browser and the server).
export const PURCHASE_STATUSES = ["planned", "ordered", "delivered", "paid"] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];
export const PURCHASE_STATUS_LABEL: Record<PurchaseStatus, string> = { planned: "Planned", ordered: "Ordered", delivered: "Delivered", paid: "Paid" };
export const PURCHASE_STATUS_BADGE: Record<PurchaseStatus, string> = {
  planned: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
  ordered: "bg-sky-500/10 text-sky-600 dark:text-sky-300",
  delivered: "bg-amber-500/10 text-amber-600 dark:text-amber-300",
  paid: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
};

const ordinal = (n: number) => {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10]}`;
};
export type PurchaseKind = "purchase" | "subcontract";
/** Wording of the two kinds that share the purchases engine. */
export const KIND_TEXT: Record<PurchaseKind, { one: string; many: string; party: string; what: string; whatHint: string }> = {
  purchase: { one: "Purchase", many: "Purchases", party: "Supplier", what: "What was purchased", whatHint: "e.g. Steel plates, bolts and fasteners" },
  subcontract: { one: "Sub Contract", many: "Sub Contracts", party: "Sub contractor", what: "Scope of work", whatHint: "e.g. Fabrication and erection of steel frame" },
};
export const asKind = (k: unknown): PurchaseKind => (k === "subcontract" ? "subcontract" : "purchase");
/** 1 -> "1st Purchase", 2 -> "2nd Purchase" ... (or "1st Sub Contract") */
export const purchaseHeading = (no: number, kind: PurchaseKind = "purchase") => `${ordinal(no)} ${KIND_TEXT[kind].one}`;
export const MAX_PURCHASES_PER_PROJECT = 50;
