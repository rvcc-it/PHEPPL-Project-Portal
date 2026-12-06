-- 0024: a record whose profit margin is below 20 % needs MANAGEMENT APPROVAL before it can be marked Won.
-- (20 is also MIN_PROFIT_MARGIN in src/lib/tender-constants.ts - change both together.)
begin;

insert into "proj-dashboard-permissions" (code, name, description, group_name) values
 ('tender.approve', 'Approve low-margin tenders', 'Approve or reject tenders whose profit margin is below 20 %', 'Marketing')
on conflict (code) do nothing;

insert into "proj-dashboard-role-permissions" (role_id, permission_id)
select r.id, p.id from "proj-dashboard-roles" r join "proj-dashboard-permissions" p on p.code = 'tender.approve'
where r.code = 'management'
on conflict do nothing;

alter table "proj-dashboard-tenders"
  add column if not exists approval_status  text check (approval_status in ('pending','approved','rejected')),
  add column if not exists approval_by      uuid references "proj-dashboard-users"(id) on delete set null,
  add column if not exists approval_at      timestamptz,
  add column if not exists approval_remarks text;

-- Records that are already below the threshold and not Won yet go to Management for a decision.
update "proj-dashboard-tenders" set approval_status = 'pending'
 where profit_margin is not null and profit_margin < 20 and status <> 'won' and approval_status is null;

-- Database guard: only an approver can approve / reject, and a low-margin record cannot become Won without approval.
create or replace function app_tender_approval_guard() returns trigger language plpgsql as $$
begin
  if new.approval_status is distinct from old.approval_status and new.approval_status in ('approved','rejected') and not app_has_perm('tender.approve') then
    raise exception 'Permission denied: only management can approve or reject a tender' using errcode = '42501';
  end if;
  if new.status = 'won' and old.status is distinct from 'won' and new.profit_margin is not null and new.profit_margin < 20
     and new.approval_status is distinct from 'approved' then
    raise exception 'Profit margin is below 20 %%: management approval is required before this record can be marked Won' using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists trg_tender_approval_guard on "proj-dashboard-tenders";
create trigger trg_tender_approval_guard before update on "proj-dashboard-tenders"
  for each row execute function app_tender_approval_guard();

-- Management (no tender.manage) records its decision through this function.
create or replace function app_tender_decide(p_tender uuid, p_decision text, p_remarks text) returns void
language plpgsql security definer set search_path = public as $$
declare cur text; margin numeric;
begin
  if app_uid() is null then
    raise exception 'Permission denied: not signed in' using errcode = '42501';
  end if;
  if not app_has_perm('tender.approve') then
    raise exception 'Permission denied: only management can approve or reject a tender' using errcode = '42501';
  end if;
  if p_decision not in ('approved','rejected') then
    raise exception 'Unknown decision' using errcode = '22023';
  end if;
  select approval_status, profit_margin into cur, margin from "proj-dashboard-tenders" where id = p_tender for update;
  if not found then
    raise exception 'Record not found' using errcode = 'P0002';
  end if;
  if cur is null or margin is null or margin >= 20 then
    raise exception 'This record does not need approval' using errcode = '23514';
  end if;
  update "proj-dashboard-tenders"
     set approval_status = p_decision, approval_by = app_uid(), approval_at = now(), approval_remarks = nullif(trim(p_remarks), '')
   where id = p_tender;
end $$;

revoke all on function app_tender_decide(uuid, text, text) from public;
grant execute on function app_tender_decide(uuid, text, text) to app_authenticated;

commit;
