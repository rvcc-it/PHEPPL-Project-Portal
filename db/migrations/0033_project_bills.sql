-- 0033: Project Bills (Purchases section) - advance paid and billing 1, 2, 3 ... per Won project; Accounts sees it read only.
-- Permissions are reused: purchases.view / purchases.manage to see / edit, accounts.view / accounts.manage to see.
begin;

create table if not exists "proj-dashboard-project-bills" (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references "proj-dashboard-projects"(id) on delete cascade,
  kind       text not null check (kind in ('advance','bill')),
  bill_no    int  not null default 0,                                  -- 0 for the advance, 1, 2, 3 ... for billings (renumbered on delete)
  bill_date  date,
  amount     numeric(14,2) not null check (amount > 0),
  remarks    text,
  created_by uuid references "proj-dashboard-users"(id) on delete set null,
  updated_by uuid references "proj-dashboard-users"(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'advance' and bill_no = 0) or (kind = 'bill' and bill_no >= 1))
);
create unique index if not exists uq_project_bills_advance on "proj-dashboard-project-bills"(project_id) where kind = 'advance';
create index if not exists idx_project_bills_project on "proj-dashboard-project-bills"(project_id, kind, bill_no);
create index if not exists idx_project_bills_date on "proj-dashboard-project-bills"(bill_date);

drop trigger if exists trg_updated_proj_dashboard_project_bills on "proj-dashboard-project-bills";
create trigger trg_updated_proj_dashboard_project_bills before update on "proj-dashboard-project-bills"
  for each row execute function set_updated_at();

-- Won projects with their value (project value = the project's estimated value, else the tender's expected cost).
create or replace function app_bill_projects()
returns table (project_id uuid, project_code text, project_name text, client text, project_value numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (app_has_perm('purchases.view') or app_has_perm('purchases.manage') or app_has_perm('accounts.view') or app_has_perm('accounts.manage')) then
    raise exception 'Permission denied: no access to Project Bills' using errcode = '42501';
  end if;
  return query
    select p.id, p.code, p.name, p.client_name, coalesce(p.estimated_value, t.expected_cost)
      from "proj-dashboard-projects" p join "proj-dashboard-tenders" t on t.id = p.tender_id
     where p.deleted_at is null and p.is_archived = false;
end $$;
revoke all on function app_bill_projects() from public;
grant execute on function app_bill_projects() to app_authenticated;

alter table "proj-dashboard-project-bills" enable row level security;
drop policy if exists project_bills_select on "proj-dashboard-project-bills";
create policy project_bills_select on "proj-dashboard-project-bills" for select to app_authenticated
  using (app_has_perm('purchases.view') or app_has_perm('purchases.manage') or app_has_perm('accounts.view') or app_has_perm('accounts.manage'));
drop policy if exists project_bills_insert on "proj-dashboard-project-bills";
create policy project_bills_insert on "proj-dashboard-project-bills" for insert to app_authenticated
  with check (app_has_perm('purchases.manage') and app_is_won_project(project_id));
drop policy if exists project_bills_update on "proj-dashboard-project-bills";
create policy project_bills_update on "proj-dashboard-project-bills" for update to app_authenticated
  using (app_has_perm('purchases.manage')) with check (app_has_perm('purchases.manage') and app_is_won_project(project_id));
drop policy if exists project_bills_delete on "proj-dashboard-project-bills";
create policy project_bills_delete on "proj-dashboard-project-bills" for delete to app_authenticated using (app_has_perm('purchases.manage'));
grant select, insert, update, delete on "proj-dashboard-project-bills" to app_authenticated;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table "proj-dashboard-project-bills" from anon, authenticated;
    revoke all on function app_bill_projects() from anon, authenticated;
  end if;
end $$;

commit;
