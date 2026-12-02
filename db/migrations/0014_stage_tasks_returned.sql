-- 0014: stage status "Submitted" (was "Approved"), per-stage "tasks done" checklist, and the date a record was last returned to Marketing.
begin;

-- status: approved -> submitted
alter table "proj-dashboard-tender-stages" drop constraint if exists "proj-dashboard-tender-stages_status_check";
update "proj-dashboard-tender-stages" set status = 'submitted' where status = 'approved';
alter table "proj-dashboard-tender-stages"
  add constraint "proj-dashboard-tender-stages_status_check" check (status in ('pending','in_progress','submitted','changes_requested'));

-- tasks done: any of dwg_pdf, design, boq
alter table "proj-dashboard-tender-stages"
  add column if not exists tasks text[] not null default '{}';
alter table "proj-dashboard-tender-stages" drop constraint if exists tender_stages_tasks_check;
alter table "proj-dashboard-tender-stages"
  add constraint tender_stages_tasks_check check (tasks <@ array['dwg_pdf','design','boq']::text[]);

-- when / from whom a record last came back to Marketing
alter table "proj-dashboard-tenders"
  add column if not exists returned_at timestamptz,
  add column if not exists returned_from text check (returned_from in ('design','production'));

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
         returned_at   = case when p_to = 'marketing' and cur <> 'marketing' then now() else returned_at end,
         returned_from = case when p_to = 'marketing' and cur <> 'marketing' then cur else returned_from end,
         updated_by = app_uid()
   where id = p_tender;
  -- a record that is (re)sent to a department starts that department's latest action as Pending again
  if p_to in ('design','production') then
    update "proj-dashboard-tender-stages" s
       set status = 'pending', tasks = '{}', updated_at = now()
     where s.tender_id = p_tender and s.department = p_to and s.status <> 'pending'
       and s.stage_no = (select greatest(1, t.meetings_count) from "proj-dashboard-tenders" t where t.id = p_tender);
  end if;
end $$;

revoke all on function app_tender_handoff(uuid, text) from public;
grant execute on function app_tender_handoff(uuid, text) to app_authenticated;

commit;
