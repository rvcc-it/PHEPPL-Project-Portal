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
/** 1 -> "1st Purchase", 2 -> "2nd Purchase" ... */
export const purchaseHeading = (no: number) => `${ordinal(no)} Purchase`;
export const MAX_PURCHASES_PER_PROJECT = 50;
