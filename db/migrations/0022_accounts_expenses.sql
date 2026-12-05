-- 0022: Accounts section - monthly company expenses (overheads, rent, utilities, ...).
begin;

insert into "proj-dashboard-permissions" (code, name, description, group_name) values
 ('accounts.view',   'View Accounts',   'Open the Accounts pages (overview and company expenses)', 'Accounts'),
 ('accounts.manage', 'Manage Accounts', 'Add, edit and delete company expense entries',           'Accounts')
on conflict (code) do nothing;

create table if not exists "proj-dashboard-company-expenses" (
  id            uuid primary key default gen_random_uuid(),
  expense_month date not null check (expense_month = date_trunc('month', expense_month)::date), -- always the 1st of the month
  category      text not null check (category in ('overhead','rent','utilities','travel','office','maintenance','other')),
  description   text,
  amount        numeric(14,2) not null check (amount > 0),
  created_by    uuid references "proj-dashboard-users"(id) on delete set null,
  updated_by    uuid references "proj-dashboard-users"(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists idx_company_expenses_month on "proj-dashboard-company-expenses"(expense_month desc);

drop trigger if exists trg_updated_proj_dashboard_company_expenses on "proj-dashboard-company-expenses";
create trigger trg_updated_proj_dashboard_company_expenses before update on "proj-dashboard-company-expenses"
  for each row execute function set_updated_at();

alter table "proj-dashboard-company-expenses" enable row level security;
drop policy if exists expenses_select on "proj-dashboard-company-expenses";
create policy expenses_select on "proj-dashboard-company-expenses" for select to app_authenticated using (app_has_perm('accounts.view') or app_has_perm('accounts.manage'));
drop policy if exists expenses_insert on "proj-dashboard-company-expenses";
create policy expenses_insert on "proj-dashboard-company-expenses" for insert to app_authenticated with check (app_has_perm('accounts.manage'));
drop policy if exists expenses_update on "proj-dashboard-company-expenses";
create policy expenses_update on "proj-dashboard-company-expenses" for update to app_authenticated using (app_has_perm('accounts.manage')) with check (app_has_perm('accounts.manage'));
drop policy if exists expenses_delete on "proj-dashboard-company-expenses";
create policy expenses_delete on "proj-dashboard-company-expenses" for delete to app_authenticated using (app_has_perm('accounts.manage'));
grant select, insert, update, delete on "proj-dashboard-company-expenses" to app_authenticated;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table "proj-dashboard-company-expenses" from anon, authenticated;
  end if;
end $$;

commit;
