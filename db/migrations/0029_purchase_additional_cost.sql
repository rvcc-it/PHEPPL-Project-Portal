-- 0029: additional cost on a purchase (freight, installation, taxes ...). The purchase total = amount + additional cost.
begin;
alter table "proj-dashboard-purchases" add column if not exists additional_cost numeric(14,2) not null default 0 check (additional_cost >= 0);
alter table "proj-dashboard-purchases" add column if not exists total_cost numeric(15,2) generated always as (amount + additional_cost) stored;
commit;
