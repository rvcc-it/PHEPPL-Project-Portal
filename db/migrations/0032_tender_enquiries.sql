-- 0032: Tender Enquiries (Marketing & Tender) - enquiries received before they become leads / tenders. Number: PHEPPL-TEN-001, 002 ...
-- Same permissions as Marketing & Tender (tender.view / tender.manage).
begin;

create table if not exists "proj-dashboard-tender-enquiries" (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique,                                 -- PHEPPL-TEN-001
  name            text not null check (length(trim(name)) > 0 and length(name) <= 200),
  location        text,
  client_name     text,
  source_person   text,
  work_type       text not null default 'civil_pmc' check (work_type in ('civil_pmc','design','design_fab_erection','fab_erection','other')),
  work_type_other text,
  prediction_rate numeric(5,2) check (prediction_rate is null or (prediction_rate >= 0 and prediction_rate <= 100)),  -- chance of winning, %
  created_by      uuid references "proj-dashboard-users"(id) on delete set null,
  updated_by      uuid references "proj-dashboard-users"(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists idx_tender_enquiries_created on "proj-dashboard-tender-enquiries"(created_at desc);

drop trigger if exists trg_updated_proj_dashboard_tender_enquiries on "proj-dashboard-tender-enquiries";
create trigger trg_updated_proj_dashboard_tender_enquiries before update on "proj-dashboard-tender-enquiries"
  for each row execute function set_updated_at();

alter table "proj-dashboard-tender-enquiries" enable row level security;
drop policy if exists tender_enquiries_select on "proj-dashboard-tender-enquiries";
create policy tender_enquiries_select on "proj-dashboard-tender-enquiries" for select to app_authenticated using (app_has_perm('tender.view') or app_has_perm('tender.manage'));
drop policy if exists tender_enquiries_insert on "proj-dashboard-tender-enquiries";
create policy tender_enquiries_insert on "proj-dashboard-tender-enquiries" for insert to app_authenticated with check (app_has_perm('tender.manage'));
drop policy if exists tender_enquiries_update on "proj-dashboard-tender-enquiries";
create policy tender_enquiries_update on "proj-dashboard-tender-enquiries" for update to app_authenticated using (app_has_perm('tender.manage')) with check (app_has_perm('tender.manage'));
drop policy if exists tender_enquiries_delete on "proj-dashboard-tender-enquiries";
create policy tender_enquiries_delete on "proj-dashboard-tender-enquiries" for delete to app_authenticated using (app_has_perm('tender.manage'));
grant select, insert, update, delete on "proj-dashboard-tender-enquiries" to app_authenticated;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table "proj-dashboard-tender-enquiries" from anon, authenticated;
  end if;
end $$;

commit;
