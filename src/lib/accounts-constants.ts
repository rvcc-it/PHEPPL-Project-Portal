// Accounts: expense categories and small helpers (shared by the browser and the server).
export const EXPENSE_CATEGORIES = ["overhead", "rent", "utilities", "travel", "office", "maintenance", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  overhead: "Overhead Expenses", rent: "Rent", utilities: "Utilities (electricity, water, internet)", travel: "Travel & Transport",
  office: "Office & Stationery", maintenance: "Repairs & Maintenance", other: "Other Expenses",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12" or "2026-12-01" -> "Dec 2026" */
export function monthLabel(v?: string | null) {
  const m = /^(\d{4})-(\d{2})/.exec(v ?? "");
  return m ? `${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}` : "—";
}
export const currentMonth = () => new Date().toISOString().slice(0, 7);
