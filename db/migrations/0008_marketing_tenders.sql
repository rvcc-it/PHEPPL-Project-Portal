-- Marketing & Tender register: one row per lead / tender, with an auto-generated code (PHEPPL-26-001).
-- Access is controlled by two new permissions: tender.view (read) and tender.manage (create / edit / delete).

insert into "proj-dashboard-permissions" (code, name, description, group_name) values
 ('tender.view',   'View marketing & tenders',   'Open the Marketing & Tender page (read only)',        'Marketing'),
 ('tender.manage', 'Manage marketing & tenders', 'Create, edit and delete marketing / tender records', 'Marketing')
on conflict (code) do nothing;

-- super_admin is hard-wired to everything; management gets read access by default (change it in Users & Access > Roles)
insert into "proj-dashboard-role-permissions" (role_id, permission_id)
select r.id, p.id from "proj-dashboard-roles" r join "proj-dashboard-permissions" p on p.code = 'tender.view'
where r.code = 'management'
on conflict do nothing;

create table "proj-dashboard-tenders" (
  id               uuid primary key default gen_random_uuid(),
  code             text not null check (code ~ '^PHEPPL-[0-9]{2}-[0-9]{3,}$'),
  name             text not null check (length(trim(name)) > 0),
  location         text,
  client_name      text,
  source_person    text,
  work_type        text not null check (work_type in ('civil_pmc','design','design_fab_erection','fab_erection','other')),
  work_type_other  text,
  start_date       date,
  meetings_count   smallint not null default 0 check (meetings_count between 0 and 20),
  meeting_dates    jsonb not null default '[]'::jsonb check (jsonb_typeof(meeting_dates) = 'array'),
  finalised_date   date,
  status           text not null default 'new_lead'
                   check (status in ('new_lead','in_discussion','proposal_submitted','negotiation','won','lost','on_hold')),
  remarks          text,
  action_needed    text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid references "proj-dashboard-users"(id) on delete set null,
  updated_by       uuid references "proj-dashboard-users"(id) on delete set null,
  constraint chk_tender_other check (work_type <> 'other' or length(trim(coalesce(work_type_other, ''))) > 0)
);
create unique index uq_tenders_code on "proj-dashboard-tenders"(code);
create index idx_tenders_status on "proj-dashboard-tenders"(status);

create trigger trg_updated_proj_dashboard_tenders before update on "proj-dashboard-tenders"
  for each row execute function set_updated_at();

alter table "proj-dashboard-tenders" enable row level security;
create policy tenders_select on "proj-dashboard-tenders" for select to app_authenticated
  using (app_has_perm('tender.view') or app_has_perm('tender.manage'));
create policy tenders_insert on "proj-dashboard-tenders" for insert to app_authenticated with check (app_has_perm('tender.manage'));
create policy tenders_update on "proj-dashboard-tenders" for update to app_authenticated using (app_has_perm('tender.manage')) with check (app_has_perm('tender.manage'));
create policy tenders_delete on "proj-dashboard-tenders" for delete to app_authenticated using (app_has_perm('tender.manage'));
grant select, insert, update, delete on "proj-dashboard-tenders" to app_authenticated;

-- Supabase: keep the REST roles away from the new table too (no-op on plain PostgreSQL)
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table "proj-dashboard-tenders" from anon, authenticated;
  end if;
end $$;
