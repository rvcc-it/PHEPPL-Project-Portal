-- 0026: Purchases section - purchases recorded against Won projects (1st purchase, 2nd purchase, ...).
begin;

insert into "proj-dashboard-permissions" (code, name, description, group_name) values
 ('purchases.view',   'View Purchases',   'Open the Purchases pages and see the purchases of Won projects', 'Purchases'),
 ('purchases.manage', 'Manage Purchases', 'Add, edit and delete purchases on Won projects',                 'Purchases')
on conflict (code) do nothing;

insert into "proj-dashboard-roles" (code, name, description, is_system) values
 ('purchases_dept', 'Purchases', 'Purchases section only (purchases on Won projects)', true)
on conflict (code) do nothing;

insert into "proj-dashboard-role-permissions" (role_id, permission_id)
select r.id, p.id from "proj-dashboard-roles" r join "proj-dashboard-permissions" p on
  (r.code = 'purchases_dept' and p.code in ('purchases.view', 'purchases.manage'))
  or (r.code = 'management'  and p.code = 'purchases.view')
on conflict do nothing;

create table if not exists "proj-dashboard-purchases" (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references "proj-dashboard-projects"(id) on delete cascade,
  purchase_no   int  not null check (purchase_no >= 1),            -- 1st purchase, 2nd purchase ... (renumbered when one is deleted)
  purchase_date date,
  supplier      text,
  description   text not null check (length(trim(description)) > 0 and length(description) <= 500),
  amount        numeric(14,2) not null check (amount > 0),
  status        text not null default 'planned' check (status in ('planned','ordered','delivered','paid')),
  remarks       text,
  created_by    uuid references "proj-dashboard-users"(id) on delete set null,
  updated_by    uuid references "proj-dashboard-users"(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists idx_purchases_project on "proj-dashboard-purchases"(project_id, purchase_no);

drop trigger if exists trg_updated_proj_dashboard_purchases on "proj-dashboard-purchases";
create trigger trg_updated_proj_dashboard_purchases before update on "proj-dashboard-purchases"
  for each row execute function set_updated_at();

-- A Won project is one that was created from a Won marketing / tender record.
create or replace function app_is_won_project(p_project uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from "proj-dashboard-projects" where id = p_project and tender_id is not null and deleted_at is null)
$$;
revoke all on function app_is_won_project(uuid) from public;
grant execute on function app_is_won_project(uuid) to app_authenticated;

-- The Won projects a purchasing user works on (they have no access to the project pages themselves).
create or replace function app_purchase_projects()
returns table (project_id uuid, project_code text, project_name text, client text, project_location text, project_status text, tender_code text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (app_has_perm('purchases.view') or app_has_perm('purchases.manage')) then
    raise exception 'Permission denied: no access to Purchases' using errcode = '42501';
  end if;
  return query
    select p.id, p.code, p.name, p.client_name, p.location, p.status, t.code
      from "proj-dashboard-projects" p join "proj-dashboard-tenders" t on t.id = p.tender_id
     where p.deleted_at is null and p.is_archived = false;
end $$;
revoke all on function app_purchase_projects() from public;
grant execute on function app_purchase_projects() to app_authenticated;

alter table "proj-dashboard-purchases" enable row level security;
drop policy if exists purchases_select on "proj-dashboard-purchases";
create policy purchases_select on "proj-dashboard-purchases" for select to app_authenticated
  using (app_has_perm('purchases.view') or app_has_perm('purchases.manage') or (app_has_perm('project.view_contract_value') and app_can_view_project(project_id)));
drop policy if exists purchases_insert on "proj-dashboard-purchases";
create policy purchases_insert on "proj-dashboard-purchases" for insert to app_authenticated
  with check (app_has_perm('purchases.manage') and app_is_won_project(project_id));
drop policy if exists purchases_update on "proj-dashboard-purchases";
create policy purchases_update on "proj-dashboard-purchases" for update to app_authenticated
  using (app_has_perm('purchases.manage')) with check (app_has_perm('purchases.manage') and app_is_won_project(project_id));
drop policy if exists purchases_delete on "proj-dashboard-purchases";
create policy purchases_delete on "proj-dashboard-purchases" for delete to app_authenticated using (app_has_perm('purchases.manage'));
grant select, insert, update, delete on "proj-dashboard-purchases" to app_authenticated;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table "proj-dashboard-purchases" from anon, authenticated;
    revoke all on function app_is_won_project(uuid) from anon, authenticated;
    revoke all on function app_purchase_projects() from anon, authenticated;
  end if;
end $$;

commit;
