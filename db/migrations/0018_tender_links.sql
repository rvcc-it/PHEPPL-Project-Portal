-- 0018: Design / Production attach shared-drive links (OneDrive, Google Drive, ...) to a record instead of uploading files.
begin;

create table if not exists "proj-dashboard-tender-links" (
  id          uuid primary key default gen_random_uuid(),
  tender_id   uuid not null references "proj-dashboard-tenders"(id) on delete cascade,
  department  text not null check (department in ('design','production')),
  title       text not null check (length(trim(title)) > 0 and length(title) <= 200),
  url         text not null check (url ~* '^https://' and length(url) <= 2000),
  created_by  uuid references "proj-dashboard-users"(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists idx_tender_links_tender on "proj-dashboard-tender-links"(tender_id);

alter table "proj-dashboard-tender-links" enable row level security;

drop policy if exists tender_links_select on "proj-dashboard-tender-links";
create policy tender_links_select on "proj-dashboard-tender-links" for select to app_authenticated
  using (app_has_perm('tender.view') or app_has_perm('tender.manage')
      or (department = 'design' and (app_has_perm('design.view') or app_has_perm('design.manage')))
      or (department = 'production' and (app_has_perm('production.view') or app_has_perm('production.manage'))));
drop policy if exists tender_links_insert on "proj-dashboard-tender-links";
create policy tender_links_insert on "proj-dashboard-tender-links" for insert to app_authenticated
  with check ((department = 'design' and app_has_perm('design.manage')) or (department = 'production' and app_has_perm('production.manage')));
drop policy if exists tender_links_delete on "proj-dashboard-tender-links";
create policy tender_links_delete on "proj-dashboard-tender-links" for delete to app_authenticated
  using ((department = 'design' and app_has_perm('design.manage')) or (department = 'production' and app_has_perm('production.manage')));
grant select, insert, delete on "proj-dashboard-tender-links" to app_authenticated;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table "proj-dashboard-tender-links" from anon, authenticated;
  end if;
end $$;

commit;
