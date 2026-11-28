-- HR registers (Staff Data, Assets), department pages permissions, and the link from a project back to the
-- marketing / tender record it was created from.

-- ---------- permissions -------------------------------------------------
insert into "proj-dashboard-permissions" (code, name, description, group_name) values
 ('hr.manage',       'Manage HR records',    'Add, edit and delete staff and asset records',          'HR'),
 ('design.view',     'View Design Department',     'Open the Design Department pages',                'Departments'),
 ('production.view', 'View Production Department', 'Open the Production Department pages',           'Departments')
on conflict (code) do nothing;

-- ---------- staff -------------------------------------------------------
create table "proj-dashboard-staff" (
  id            uuid primary key default gen_random_uuid(),
  emp_no        text not null check (emp_no ~ '^EMP-[0-9]{3,}$'),
  full_name     text not null check (length(trim(full_name)) > 0),
  email         text,
  phone         text,
  department    text,
  job_title     text,
  joining_date  date,
  date_of_birth date,
  status        text not null default 'active' check (status in ('active','on_leave','resigned')),
  remarks       text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references "proj-dashboard-users"(id) on delete set null,
  updated_by    uuid references "proj-dashboard-users"(id) on delete set null,
  constraint chk_staff_dates check (joining_date is null or date_of_birth is null or joining_date > date_of_birth)
);
create unique index uq_staff_emp_no on "proj-dashboard-staff"(emp_no);
create unique index uq_staff_email on "proj-dashboard-staff"(lower(email)) where email is not null;
create trigger trg_updated_proj_dashboard_staff before update on "proj-dashboard-staff"
  for each row execute function set_updated_at();

-- ---------- assets (vehicles, IT, furniture, equipment …) ---------------
create table "proj-dashboard-assets" (
  id             uuid primary key default gen_random_uuid(),
  asset_no       text not null check (asset_no ~ '^AST-[0-9]{3,}$'),
  category       text not null check (category in ('vehicle','it','furniture','equipment','other')),
  category_other text,
  name           text not null check (length(trim(name)) > 0),
  identifier     text,                                            -- plate number / serial number
  assigned_to    uuid references "proj-dashboard-staff"(id) on delete set null,
  assigned_date  date,
  status         text not null default 'available' check (status in ('in_use','available','maintenance','retired')),
  remarks        text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  created_by     uuid references "proj-dashboard-users"(id) on delete set null,
  updated_by     uuid references "proj-dashboard-users"(id) on delete set null,
  constraint chk_asset_other check (category <> 'other' or length(trim(coalesce(category_other, ''))) > 0)
);
create unique index uq_assets_asset_no on "proj-dashboard-assets"(asset_no);
create index idx_assets_assigned_to on "proj-dashboard-assets"(assigned_to);
create trigger trg_updated_proj_dashboard_assets before update on "proj-dashboard-assets"
  for each row execute function set_updated_at();

-- ---------- project <- tender link --------------------------------------
alter table "proj-dashboard-projects" add column tender_id uuid references "proj-dashboard-tenders"(id) on delete set null;
create unique index uq_projects_tender on "proj-dashboard-projects"(tender_id) where tender_id is not null;

-- ---------- row level security ------------------------------------------
alter table "proj-dashboard-staff"  enable row level security;
alter table "proj-dashboard-assets" enable row level security;

create policy staff_select on "proj-dashboard-staff" for select to app_authenticated using (app_has_perm('hr.view') or app_has_perm('hr.manage'));
create policy staff_insert on "proj-dashboard-staff" for insert to app_authenticated with check (app_has_perm('hr.manage'));
create policy staff_update on "proj-dashboard-staff" for update to app_authenticated using (app_has_perm('hr.manage')) with check (app_has_perm('hr.manage'));
create policy staff_delete on "proj-dashboard-staff" for delete to app_authenticated using (app_has_perm('hr.manage'));

create policy assets_select on "proj-dashboard-assets" for select to app_authenticated using (app_has_perm('hr.view') or app_has_perm('hr.manage'));
create policy assets_insert on "proj-dashboard-assets" for insert to app_authenticated with check (app_has_perm('hr.manage'));
create policy assets_update on "proj-dashboard-assets" for update to app_authenticated using (app_has_perm('hr.manage')) with check (app_has_perm('hr.manage'));
create policy assets_delete on "proj-dashboard-assets" for delete to app_authenticated using (app_has_perm('hr.manage'));

grant select, insert, update, delete on "proj-dashboard-staff", "proj-dashboard-assets" to app_authenticated;

-- Supabase: keep the REST roles away from the new tables too (no-op on plain PostgreSQL)
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table "proj-dashboard-staff", "proj-dashboard-assets" from anon, authenticated;
  end if;
end $$;
