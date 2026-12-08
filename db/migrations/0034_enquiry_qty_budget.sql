-- 0034: Tender Enquiries - quantity (free text, e.g. "275 MT") and approved budget.
begin;
alter table "proj-dashboard-tender-enquiries" add column if not exists qty text check (qty is null or length(qty) <= 100);
alter table "proj-dashboard-tender-enquiries" add column if not exists approved_budget numeric(14,2) check (approved_budget is null or approved_budget >= 0);
commit;
