-- 0013: department hand-off workflow.
--   Marketing & Tender -> Design (approval per meeting) -> back to Marketing -> (optionally) Production -> back to Marketing.
--   * every record starts with Design, whatever its type of work
--   * each department records one approval stage per meeting (1st, 2nd, ... approval) with a status and remarks
--   * "current_department" says who holds the record right now
begin;

alter table "proj-dashboard-tenders"
  add column if not exists current_department text not null default 'design'
      check (current_department in ('marketing','design','production')),
  add column if not exists sent_to_production_at timestamptz;

-- Records that are already decided stay with Marketing; everything still open goes to Design.
update "proj-dashboard-tenders" set current_department = 'marketing' where status in ('won','lost');

-- ---------- approval stages (one row per record + department + meeting) -----
create table if not exists "proj-dashboard-tender-stages" (
  id          uuid primary key default gen_random_uuid(),
  tender_id   uuid not null references "proj-dashboard-tenders"(id) on delete cascade,
  department  text not null check (department in ('design','production')),
  stage_no    smallint not null check (stage_no between 1 and 10),
  status      text not null default 'pending' check (status in ('pending','in_progress','approved','changes_requested')),
  remarks     text,
  updated_by  uuid references "proj-dashboard-users"(id) on delete set null,
  updated_at  timestamptz not null default now(),
  constraint uq_tender_stage unique (tender_id, department, stage_no)
);
create index if not exists idx_tender_stages_tender on "proj-dashboard-tender-stages"(tender_id);

alter table "proj-dashboard-tender-stages" enable row level security;

drop policy if exists tender_stages_select on "proj-dashboard-tender-stages";
create policy tender_stages_select on "proj-dashboard-tender-stages" for select to app_authenticated
  using (app_has_perm('tender.view') or app_has_perm('tender.manage')
      or (department = 'design' and (app_has_perm('design.view') or app_has_perm('design.manage')))
      or (department = 'production' and (app_has_perm('production.view') or app_has_perm('production.manage'))));
drop policy if exists tender_stages_insert on "proj-dashboard-tender-stages";
create policy tender_stages_insert on "proj-dashboard-tender-stages" for insert to app_authenticated
  with check ((department = 'design' and app_has_perm('design.manage')) or (department = 'production' and app_has_perm('production.manage')));
drop policy if exists tender_stages_update on "proj-dashboard-tender-stages";
create policy tender_stages_update on "proj-dashboard-tender-stages" for update to app_authenticated
  using ((department = 'design' and app_has_perm('design.manage')) or (department = 'production' and app_has_perm('production.manage')))
  with check ((department = 'design' and app_has_perm('design.manage')) or (department = 'production' and app_has_perm('production.manage')));
grant select, insert, update on "proj-dashboard-tender-stages" to app_authenticated;

-- ---------- who can read a record -----------------------------------------
-- Design sees every record. Production sees a record once Marketing has sent it to Production.
drop policy if exists tenders_select on "proj-dashboard-tenders";
create policy tenders_select on "proj-dashboard-tenders" for select to app_authenticated
  using (app_has_perm('tender.view') or app_has_perm('tender.manage')
      or app_has_perm('design.view') or app_has_perm('design.manage')
      or ((app_has_perm('production.view') or app_has_perm('production.manage')) and sent_to_production_at is not null));

-- ---------- hand-off ---------------------------------------------------------
-- Design / Production users may not edit a tender, but they may pass it on. This function is the only way they can
-- change the holder, and it enforces the rules: a department can only return a record it holds, to Marketing.
create or replace function app_tender_handoff(p_tender uuid, p_to text) returns void
language plpgsql security definer set search_path = public as $$
declare cur text; cur_status text;
begin
  if app_uid() is null then
    raise exception 'Permission denied: not signed in' using errcode = '42501';
  end if;
  if p_to not in ('marketing','design','production') then
    raise exception 'Unknown department' using errcode = '22023';
  end if;
  select current_department, status into cur, cur_status from "proj-dashboard-tenders" where id = p_tender for update;
  if not found then
    raise exception 'Record not found' using errcode = 'P0002';
  end if;
  if p_to = 'production' and cur_status <> 'won' then
    raise exception 'Only a Won tender can be sent to Production' using errcode = '23514';
  end if;
  if not app_has_perm('tender.manage') then
    -- Design may return a record to Marketing or (when Won) pass it to Production; Production may only return it.
    if not (
         (p_to = 'marketing'  and ((cur = 'design' and app_has_perm('design.manage')) or (cur = 'production' and app_has_perm('production.manage'))))
      or (p_to = 'production' and cur = 'design' and app_has_perm('design.manage'))
    ) then
      raise exception 'Permission denied: you cannot move this record' using errcode = '42501';
    end if;
  end if;
  update "proj-dashboard-tenders"
     set current_department = p_to,
         sent_to_production_at = case when p_to = 'production' then coalesce(sent_to_production_at, now()) else sent_to_production_at end,
         updated_by = app_uid()
   where id = p_tender;
end $$;

revoke all on function app_tender_handoff(uuid, text) from public;
grant execute on function app_tender_handoff(uuid, text) to app_authenticated;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table "proj-dashboard-tender-stages" from anon, authenticated;
    revoke all on function app_tender_handoff(uuid, text) from anon, authenticated;
  end if;
end $$;

commit;
