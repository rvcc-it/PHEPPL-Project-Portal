// HR registers: option lists, labels, badge colours and small helpers (shared by the browser and the server).
export const STAFF_STATUSES = ["active", "on_leave", "resigned"] as const;
export type StaffStatus = (typeof STAFF_STATUSES)[number];
export const STAFF_STATUS_LABEL: Record<StaffStatus, string> = { active: "Active", on_leave: "On Leave", resigned: "Resigned" };
export const STAFF_STATUS_BADGE: Record<StaffStatus, string> = {
  active: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
  on_leave: "bg-amber-500/10 text-amber-600 dark:text-amber-300",
  resigned: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
};

export const ASSET_CATEGORIES = ["vehicle", "it", "furniture", "equipment", "other"] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];
export const ASSET_CATEGORY_LABEL: Record<AssetCategory, string> = {
  vehicle: "Vehicle", it: "IT", furniture: "Furniture", equipment: "Tools & Equipment", other: "Others",
};
export const ASSET_STATUSES = ["in_use", "available", "maintenance", "retired"] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];
export const ASSET_STATUS_LABEL: Record<AssetStatus, string> = { in_use: "In Use", available: "Available", maintenance: "Under Maintenance", retired: "Retired" };
export const ASSET_STATUS_BADGE: Record<AssetStatus, string> = {
  in_use: "bg-sky-500/10 text-sky-600 dark:text-sky-300",
  available: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
  maintenance: "bg-amber-500/10 text-amber-600 dark:text-amber-300",
  retired: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
};

/** Whole years between a 'YYYY-MM-DD' date of birth and today (null when unknown / invalid / in the future). */
export function ageFrom(dob?: string | null, today = new Date()): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
  const [y, m, d] = dob.split("-").map(Number);
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
  return age >= 0 ? age : null;
}
