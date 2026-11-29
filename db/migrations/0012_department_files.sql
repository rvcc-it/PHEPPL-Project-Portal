-- 0012: Design / Production department work. Departments see the marketing & tender records for their types of work
-- and attach files (drawings, quotations, ...) to them.
begin;

-- ---------- permissions -------------------------------------------------
insert into "proj-dashboard-permissions" (code, name, description, group_name) values
 ('design.manage',     'Manage Design Department',     'Upload and delete files on Design Department records',     'Departments'),
 ('production.manage', 'Manage Production Department', 'Upload and delete files on Production Department records', 'Departments')
on conflict (code) do nothing;

-- ---------- files attached to a marketing / tender record -----------------
create table if not exists "proj-dashboard-tender-files" (
  id           uuid primary key default gen_random_uuid(),
  tender_id    uuid not null references "proj-dashboard-tenders"(id) on delete cascade,
  department   text not null check (department in ('design','production')),
  file_name    text not null check (length(trim(file_name)) > 0),
  content_type text not null default 'application/octet-stream',
  file_size    bigint not null check (file_size > 0),
  storage_key  text not null,
  uploaded_by  uuid references "proj-dashboard-users"(id) on delete set null,
  created_at   timestamptz not null default now()
);
create unique index if not exists uq_tender_files_key on "proj-dashboard-tender-files"(storage_key);
create index if not exists idx_tender_files_tender on "proj-dashboard-tender-files"(tender_id);

alter table "proj-dashboard-tender-files" enable row level security;

drop policy if exists tender_files_select on "proj-dashboard-tender-files";
create policy tender_files_select on "proj-dashboard-tender-files" for select to app_authenticated
  using (app_has_perm('tender.view') or app_has_perm('tender.manage')
      or (department = 'design' and (app_has_perm('design.view') or app_has_perm('design.manage')))
      or (department = 'production' and (app_has_perm('production.view') or app_has_perm('production.manage'))));
drop policy if exists tender_files_insert on "proj-dashboard-tender-files";
create policy tender_files_insert on "proj-dashboard-tender-files" for insert to app_authenticated
  with check ((department = 'design' and app_has_perm('design.manage')) or (department = 'production' and app_has_perm('production.manage')));
drop policy if exists tender_files_delete on "proj-dashboard-tender-files";
create policy tender_files_delete on "proj-dashboard-tender-files" for delete to app_authenticated
  using ((department = 'design' and app_has_perm('design.manage')) or (department = 'production' and app_has_perm('production.manage')));
grant select, insert, delete on "proj-dashboard-tender-files" to app_authenticated;

-- ---------- department staff may read the tender records they work on ----
drop policy if exists tenders_select on "proj-dashboard-tenders";
create policy tenders_select on "proj-dashboard-tenders" for select to app_authenticated
  using (app_has_perm('tender.view') or app_has_perm('tender.manage')
      or (work_type in ('design','fab_erection','design_fab_erection') and (app_has_perm('design.view') or app_has_perm('design.manage')))
      or (work_type not in ('design','fab_erection','design_fab_erection') and (app_has_perm('production.view') or app_has_perm('production.manage'))));

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table "proj-dashboard-tender-files" from anon, authenticated;
  end if;
end $$;


commit;
