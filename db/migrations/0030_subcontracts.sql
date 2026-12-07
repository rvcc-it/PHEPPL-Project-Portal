-- 0030: Sub contract expenses live in the purchases table, told apart by "kind" ('purchase' | 'subcontract').
-- Numbering (1st, 2nd ...) is per project and per kind. Permissions are the same as for Purchases.
begin;
alter table "proj-dashboard-purchases" add column if not exists kind text not null default 'purchase' check (kind in ('purchase','subcontract'));
create index if not exists idx_purchases_project_kind on "proj-dashboard-purchases"(project_id, kind, purchase_no);
commit;


