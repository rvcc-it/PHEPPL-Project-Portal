-- =====================================================================================================
-- PHEPPL Projects Portal - UPGRADE script: migrations 0013 to 0032 in one file (for Supabase SQL editor).
-- Use this on a database that was created from docs/SUPABASE-SETUP.sql (which only contains 0001-0012).
-- Paste ALL of it into the Supabase SQL editor and press Run once. One transaction: all or nothing.
-- The statements are idempotent, so running it again (or on a database that already has some of them) is safe.
-- =====================================================================================================
begin;
create table if not exists "proj-dashboard-migrations" (name text primary key, applied_at timestamptz not null default now());

-- ------------------------------ 0013_department_workflow.sql ------------------------------
-- 0013: department hand-off workflow.
--   Marketing & Tender -> Design (approval per meeting) -> back to Marketing -> (optionally) Production -> back to Marketing.
--   * every record starts with Design, whatever its type of work
--   * each department records one approval stage per meeting (1st, 2nd, ... approval) with a status and remarks
--   * "current_department" says who holds the record right now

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

insert into "proj-dashboard-migrations"(name) values ('0013_department_workflow.sql') on conflict do nothing;

-- ------------------------------ 0014_stage_tasks_returned.sql ------------------------------
-- 0014: stage status "Submitted" (was "Approved"), per-stage "tasks done" checklist, and the date a record was last returned to Marketing.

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

insert into "proj-dashboard-migrations"(name) values ('0014_stage_tasks_returned.sql') on conflict do nothing;

-- ------------------------------ 0015_min_one_meeting.sql ------------------------------
-- 0015: a record always has at least one meeting (the number of meetings starts from 1, never 0).

update "proj-dashboard-tenders" set meetings_count = 1 where meetings_count < 1;
alter table "proj-dashboard-tenders" alter column meetings_count set default 1;
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = '"proj-dashboard-tenders"'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%meetings_count%'
  loop
    execute format('alter table "proj-dashboard-tenders" drop constraint %I', c);
  end loop;
end $$;
alter table "proj-dashboard-tenders" add constraint tenders_meetings_count_check check (meetings_count between 1 and 20);

insert into "proj-dashboard-migrations"(name) values ('0015_min_one_meeting.sql') on conflict do nothing;

-- ------------------------------ 0016_project_estimated_value.sql ------------------------------
-- 0016: editable "estimated value" of a project (starts from the tender's expected cost for projects created from a Won tender).

alter table "proj-dashboard-projects"
  add column if not exists estimated_value numeric(16,2) check (estimated_value is null or estimated_value >= 0);
update "proj-dashboard-projects" p set estimated_value = t.expected_cost
  from "proj-dashboard-tenders" t where t.id = p.tender_id and p.estimated_value is null;

insert into "proj-dashboard-migrations"(name) values ('0016_project_estimated_value.sql') on conflict do nothing;

-- ------------------------------ 0017_won_to_design.sql ------------------------------
-- 0017: every Won record belongs with Design (which sends it on to Production). Records already sent to Production are left alone.

update "proj-dashboard-tenders" set current_department = 'design'
 where status = 'won' and current_department = 'marketing' and sent_to_production_at is null;

insert into "proj-dashboard-migrations"(name) values ('0017_won_to_design.sql') on conflict do nothing;

-- ------------------------------ 0018_tender_links.sql ------------------------------
-- 0018: Design / Production attach shared-drive links (OneDrive, Google Drive, ...) to a record instead of uploading files.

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

insert into "proj-dashboard-migrations"(name) values ('0018_tender_links.sql') on conflict do nothing;

-- ------------------------------ 0019_stage_progress.sql ------------------------------
-- 0019: work progress (0/25/50/75/100 %) of each Design / Production action stage. A Submitted stage is always 100 %; a stage reset to Pending starts at 0 %.

alter table "proj-dashboard-tender-stages" add column if not exists progress smallint not null default 0;
alter table "proj-dashboard-tender-stages" drop constraint if exists "proj-dashboard-tender-stages_progress_check";
alter table "proj-dashboard-tender-stages" add constraint "proj-dashboard-tender-stages_progress_check" check (progress in (0, 25, 50, 75, 100));

update "proj-dashboard-tender-stages" set progress = 100 where status = 'submitted';

create or replace function app_stage_progress() returns trigger language plpgsql as $$
begin
  if new.status = 'submitted' then
    new.progress := 100;
  elsif tg_op = 'UPDATE' and new.status = 'pending' and old.status <> 'pending' then
    new.progress := 0;
  end if;
  return new;
end $$;

drop trigger if exists trg_stage_progress on "proj-dashboard-tender-stages";
create trigger trg_stage_progress before insert or update on "proj-dashboard-tender-stages"
  for each row execute function app_stage_progress();

insert into "proj-dashboard-migrations"(name) values ('0019_stage_progress.sql') on conflict do nothing;

-- ------------------------------ 0020_staff_salary.sql ------------------------------
-- 0020: monthly salary and other expenses per employee (the total is calculated, never stored).

alter table "proj-dashboard-staff" add column if not exists salary numeric(14,2) check (salary is null or salary >= 0);
alter table "proj-dashboard-staff" add column if not exists other_expenses numeric(14,2) check (other_expenses is null or other_expenses >= 0);

insert into "proj-dashboard-migrations"(name) values ('0020_staff_salary.sql') on conflict do nothing;

-- ------------------------------ 0021_tender_profit_margin.sql ------------------------------
-- 0021: the profit margin (%) is entered on the record; the expected project cost is calculated from it
-- (cost = contract value x (1 - margin / 100), contract value = the latest quotation amount).

alter table "proj-dashboard-tenders" add column if not exists profit_margin numeric(6,2) check (profit_margin is null or (profit_margin >= -100 and profit_margin <= 100));

-- keep what is already there: margin implied by the stored cost and the latest quotation
update "proj-dashboard-tenders" t set profit_margin = round(((q.contract - t.expected_cost) / q.contract * 100)::numeric, 2)
  from (select t2.id, (select e.value::numeric from jsonb_array_elements_text(t2.meeting_amounts) with ordinality e(value, n)
                        where e.n <= t2.meetings_count and e.value <> '' and e.value::numeric > 0 order by e.n desc limit 1) as contract
          from "proj-dashboard-tenders" t2) q
 where q.id = t.id and q.contract is not null and t.expected_cost is not null and t.profit_margin is null
   and (q.contract - t.expected_cost) / q.contract * 100 between -100 and 100;

insert into "proj-dashboard-migrations"(name) values ('0021_tender_profit_margin.sql') on conflict do nothing;

-- ------------------------------ 0022_accounts_expenses.sql ------------------------------
-- 0022: Accounts section - monthly company expenses (overheads, rent, utilities, ...).

insert into "proj-dashboard-permissions" (code, name, description, group_name) values
 ('accounts.view',   'View Accounts',   'Open the Accounts pages (overview and company expenses)', 'Accounts'),
 ('accounts.manage', 'Manage Accounts', 'Add, edit and delete company expense entries',           'Accounts')
on conflict (code) do nothing;

create table if not exists "proj-dashboard-company-expenses" (
  id            uuid primary key default gen_random_uuid(),
  expense_month date not null check (expense_month = date_trunc('month', expense_month)::date), -- always the 1st of the month
  category      text not null check (category in ('overhead','rent','utilities','travel','office','maintenance','other')),
  description   text,
  amount        numeric(14,2) not null check (amount > 0),
  created_by    uuid references "proj-dashboard-users"(id) on delete set null,
  updated_by    uuid references "proj-dashboard-users"(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists idx_company_expenses_month on "proj-dashboard-company-expenses"(expense_month desc);

drop trigger if exists trg_updated_proj_dashboard_company_expenses on "proj-dashboard-company-expenses";
create trigger trg_updated_proj_dashboard_company_expenses before update on "proj-dashboard-company-expenses"
  for each row execute function set_updated_at();

alter table "proj-dashboard-company-expenses" enable row level security;
drop policy if exists expenses_select on "proj-dashboard-company-expenses";
create policy expenses_select on "proj-dashboard-company-expenses" for select to app_authenticated using (app_has_perm('accounts.view') or app_has_perm('accounts.manage'));
drop policy if exists expenses_insert on "proj-dashboard-company-expenses";
create policy expenses_insert on "proj-dashboard-company-expenses" for insert to app_authenticated with check (app_has_perm('accounts.manage'));
drop policy if exists expenses_update on "proj-dashboard-company-expenses";
create policy expenses_update on "proj-dashboard-company-expenses" for update to app_authenticated using (app_has_perm('accounts.manage')) with check (app_has_perm('accounts.manage'));
drop policy if exists expenses_delete on "proj-dashboard-company-expenses";
create policy expenses_delete on "proj-dashboard-company-expenses" for delete to app_authenticated using (app_has_perm('accounts.manage'));
grant select, insert, update, delete on "proj-dashboard-company-expenses" to app_authenticated;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table "proj-dashboard-company-expenses" from anon, authenticated;
  end if;
end $$;

insert into "proj-dashboard-migrations"(name) values ('0022_accounts_expenses.sql') on conflict do nothing;

-- ------------------------------ 0023_department_roles.sql ------------------------------
-- 0023: one built-in role per department. Each sees only its own section (plus Notifications and Settings).
-- Super Admin keeps everything; Management additionally gets read access to every department section.

insert into "proj-dashboard-roles" (code, name, description, is_system) values
 ('marketing_tender', 'Marketing & Tender',      'Marketing & Tender section only',      true),
 ('design_dept',      'Design Department',       'Design Department section only',       true),
 ('production_dept',  'Production Department',   'Production Department section only',   true),
 ('hr_dept',          'HR',                      'HR section only (staff data, assets)', true),
 ('accounts_dept',    'Accounts',                'Accounts section only (company expenses)', true)
on conflict (code) do nothing;

insert into "proj-dashboard-role-permissions" (role_id, permission_id)
select r.id, p.id from "proj-dashboard-roles" r join "proj-dashboard-permissions" p on
  (r.code = 'marketing_tender' and p.code in ('tender.view', 'tender.manage'))
  or (r.code = 'design_dept'     and p.code in ('design.view', 'design.manage'))
  or (r.code = 'production_dept' and p.code in ('production.view', 'production.manage'))
  or (r.code = 'hr_dept'         and p.code in ('hr.view', 'hr.manage'))
  or (r.code = 'accounts_dept'   and p.code in ('accounts.view', 'accounts.manage'))
on conflict do nothing;

-- Management can see everything (read only)
insert into "proj-dashboard-role-permissions" (role_id, permission_id)
select r.id, p.id from "proj-dashboard-roles" r join "proj-dashboard-permissions" p
  on p.code in ('tender.view', 'design.view', 'production.view', 'hr.view', 'accounts.view')
where r.code = 'management'
on conflict do nothing;

insert into "proj-dashboard-migrations"(name) values ('0023_department_roles.sql') on conflict do nothing;

-- ------------------------------ 0024_low_margin_approval.sql ------------------------------
-- 0024: a record whose profit margin is below 20 % needs MANAGEMENT APPROVAL before it can be marked Won.
-- (20 is also MIN_PROFIT_MARGIN in src/lib/tender-constants.ts - change both together.)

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

insert into "proj-dashboard-migrations"(name) values ('0024_low_margin_approval.sql') on conflict do nothing;

-- ------------------------------ 0025_employee_code_pheppl.sql ------------------------------
-- 0025: employee numbers are now PHEPPL-001, PHEPPL-002 ... (were EMP-001). Existing employees are renumbered with the same digits.

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = '"proj-dashboard-staff"'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%emp_no%'
  loop
    execute format('alter table "proj-dashboard-staff" drop constraint %I', c.conname);
  end loop;
end $$;

update "proj-dashboard-staff" set emp_no = 'PHEPPL-' || substring(emp_no from '[0-9]+$') where emp_no like 'EMP-%';

alter table "proj-dashboard-staff" add constraint chk_staff_emp_no check (emp_no ~ '^PHEPPL-[0-9]{3,}$');

insert into "proj-dashboard-migrations"(name) values ('0025_employee_code_pheppl.sql') on conflict do nothing;

-- ------------------------------ 0026_purchases.sql ------------------------------
-- 0026: Purchases section - purchases recorded against Won projects (1st purchase, 2nd purchase, ...).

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

insert into "proj-dashboard-migrations"(name) values ('0026_purchases.sql') on conflict do nothing;

-- ------------------------------ 0027_purchases_in_accounts.sql ------------------------------
-- 0027: purchases also show in Accounts (Purchase Expenses, project by project). Accounts users get READ access to purchases;
-- only Purchases managers can change them.

drop policy if exists purchases_select on "proj-dashboard-purchases";
create policy purchases_select on "proj-dashboard-purchases" for select to app_authenticated
  using (app_has_perm('purchases.view') or app_has_perm('purchases.manage')
      or app_has_perm('accounts.view') or app_has_perm('accounts.manage')
      or (app_has_perm('project.view_contract_value') and app_can_view_project(project_id)));

create or replace function app_purchase_projects()
returns table (project_id uuid, project_code text, project_name text, client text, project_location text, project_status text, tender_code text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (app_has_perm('purchases.view') or app_has_perm('purchases.manage') or app_has_perm('accounts.view') or app_has_perm('accounts.manage')) then
    raise exception 'Permission denied: no access to Purchases' using errcode = '42501';
  end if;
  return query
    select p.id, p.code, p.name, p.client_name, p.location, p.status, t.code
      from "proj-dashboard-projects" p join "proj-dashboard-tenders" t on t.id = p.tender_id
     where p.deleted_at is null and p.is_archived = false;
end $$;

insert into "proj-dashboard-migrations"(name) values ('0027_purchases_in_accounts.sql') on conflict do nothing;

-- ------------------------------ 0028_quotation_ref_no.sql ------------------------------
-- 0028: quotation reference number on the Marketing & Tender record.

alter table "proj-dashboard-tenders" add column if not exists quotation_ref_no text check (quotation_ref_no is null or char_length(quotation_ref_no) <= 100);

insert into "proj-dashboard-migrations"(name) values ('0028_quotation_ref_no.sql') on conflict do nothing;

-- ------------------------------ 0029_purchase_additional_cost.sql ------------------------------
-- 0029: additional cost on a purchase (freight, installation, taxes ...). The purchase total = amount + additional cost.

alter table "proj-dashboard-purchases" add column if not exists additional_cost numeric(14,2) not null default 0 check (additional_cost >= 0);
alter table "proj-dashboard-purchases" add column if not exists total_cost numeric(15,2) generated always as (amount + additional_cost) stored;

insert into "proj-dashboard-migrations"(name) values ('0029_purchase_additional_cost.sql') on conflict do nothing;

-- ------------------------------ 0030_subcontracts.sql ------------------------------
-- 0030: Sub contract expenses live in the purchases table, told apart by "kind" ('purchase' | 'subcontract').
-- Numbering (1st, 2nd ...) is per project and per kind. Permissions are the same as for Purchases.

alter table "proj-dashboard-purchases" add column if not exists kind text not null default 'purchase' check (kind in ('purchase','subcontract'));
create index if not exists idx_purchases_project_kind on "proj-dashboard-purchases"(project_id, kind, purchase_no);

insert into "proj-dashboard-migrations"(name) values ('0030_subcontracts.sql') on conflict do nothing;

-- ------------------------------ 0031_accounts_mark_paid.sql ------------------------------
-- 0031: Accounts can only switch a purchase / sub contract between Paid and Unpaid (nothing else).
-- Unpaid = 'delivered' (still an expense, still to be paid). Done through a function so Accounts needs no write access to the table.

create or replace function app_set_purchase_paid(p_id uuid, p_paid boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not app_has_perm('accounts.manage') then
    raise exception 'Permission denied: you cannot update payment status' using errcode = '42501';
  end if;
  update "proj-dashboard-purchases" set status = case when p_paid then 'paid' else 'delivered' end, updated_by = app_uid() where id = p_id;
end $$;
revoke all on function app_set_purchase_paid(uuid, boolean) from public;
grant execute on function app_set_purchase_paid(uuid, boolean) to app_authenticated;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function app_set_purchase_paid(uuid, boolean) from anon, authenticated;
  end if;
end $$;

insert into "proj-dashboard-migrations"(name) values ('0031_accounts_mark_paid.sql') on conflict do nothing;

-- ------------------------------ 0032_tender_enquiries.sql ------------------------------
-- 0032: Tender Enquiries (Marketing & Tender) - enquiries received before they become leads / tenders. Number: PHEPPL-TEN-001, 002 ...
-- Same permissions as Marketing & Tender (tender.view / tender.manage).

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

insert into "proj-dashboard-migrations"(name) values ('0032_tender_enquiries.sql') on conflict do nothing;

-- 0033: Project Bills (Purchases section) - advance paid and billing 1, 2, 3 ... per Won project; Accounts sees it read only.
-- Permissions are reused: purchases.view / purchases.manage to see / edit, accounts.view / accounts.manage to see.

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

insert into "proj-dashboard-migrations"(name) values ('0033_project_bills.sql') on conflict do nothing;

-- 0034: Tender Enquiries - quantity (free text, e.g. "275 MT") and approved budget.

alter table "proj-dashboard-tender-enquiries" add column if not exists qty text check (qty is null or length(qty) <= 100);
alter table "proj-dashboard-tender-enquiries" add column if not exists approved_budget numeric(14,2) check (approved_budget is null or approved_budget >= 0);

insert into "proj-dashboard-migrations"(name) values ('0034_enquiry_qty_budget.sql') on conflict do nothing;

-- 0035: Project Bill moves from Purchases to the project page (Projects section); Accounts keeps a read only view.
-- View: project.view_contract_value (on projects the user can see) or accounts.view / accounts.manage.
-- Edit: project.edit_contract_value on projects the user can edit.

create or replace function app_bill_projects()
returns table (project_id uuid, project_code text, project_name text, client text, project_value numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_acc boolean := app_has_perm('accounts.view') or app_has_perm('accounts.manage');
begin
  if not (v_acc or app_has_perm('project.view_contract_value')) then
    raise exception 'Permission denied: no access to Project Bills' using errcode = '42501';
  end if;
  return query
    select p.id, p.code, p.name, p.client_name, coalesce(p.estimated_value, t.expected_cost)
      from "proj-dashboard-projects" p join "proj-dashboard-tenders" t on t.id = p.tender_id
     where p.deleted_at is null and p.is_archived = false and (v_acc or app_can_view_project(p.id));
end $$;

drop policy if exists project_bills_select on "proj-dashboard-project-bills";
create policy project_bills_select on "proj-dashboard-project-bills" for select to app_authenticated
  using (app_has_perm('accounts.view') or app_has_perm('accounts.manage') or (app_has_perm('project.view_contract_value') and app_can_view_project(project_id)));
drop policy if exists project_bills_insert on "proj-dashboard-project-bills";
create policy project_bills_insert on "proj-dashboard-project-bills" for insert to app_authenticated
  with check (app_has_perm('project.edit_contract_value') and app_can_edit_project(project_id) and app_is_won_project(project_id));
drop policy if exists project_bills_update on "proj-dashboard-project-bills";
create policy project_bills_update on "proj-dashboard-project-bills" for update to app_authenticated
  using (app_has_perm('project.edit_contract_value') and app_can_edit_project(project_id))
  with check (app_has_perm('project.edit_contract_value') and app_can_edit_project(project_id) and app_is_won_project(project_id));
drop policy if exists project_bills_delete on "proj-dashboard-project-bills";
create policy project_bills_delete on "proj-dashboard-project-bills" for delete to app_authenticated
  using (app_has_perm('project.edit_contract_value') and app_can_edit_project(project_id));

insert into "proj-dashboard-migrations"(name) values ('0035_bills_in_projects.sql') on conflict do nothing;

-- 0036: Tender Enquiries - date the enquiry was received (existing rows start from the day they were created).

alter table "proj-dashboard-tender-enquiries" add column if not exists enquiry_date date;
update "proj-dashboard-tender-enquiries" set enquiry_date = created_at::date where enquiry_date is null;

insert into "proj-dashboard-migrations"(name) values ('0036_enquiry_date.sql') on conflict do nothing;

-- 0037: "Project value" on Project Bills = the Marketing & Tender contract value (latest quotation amount);
-- falls back to the project's estimated value, then the tender's expected cost, when no quotation amount exists.

create or replace function app_bill_projects()
returns table (project_id uuid, project_code text, project_name text, client text, project_value numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_acc boolean := app_has_perm('accounts.view') or app_has_perm('accounts.manage');
begin
  if not (v_acc or app_has_perm('project.view_contract_value')) then
    raise exception 'Permission denied: no access to Project Bills' using errcode = '42501';
  end if;
  return query
    select p.id, p.code, p.name, p.client_name,
           coalesce(
             (select e.value::numeric from jsonb_array_elements_text(t.meeting_amounts) with ordinality e(value, n)
               where e.n <= t.meetings_count and e.value <> '' and e.value::numeric > 0 order by e.n desc limit 1),
             p.estimated_value, t.expected_cost)
      from "proj-dashboard-projects" p join "proj-dashboard-tenders" t on t.id = p.tender_id
     where p.deleted_at is null and p.is_archived = false and (v_acc or app_can_view_project(p.id));
end $$;

insert into "proj-dashboard-migrations"(name) values ('0037_bill_project_value.sql') on conflict do nothing;

commit;
