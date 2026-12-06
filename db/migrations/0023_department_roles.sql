-- 0023: one built-in role per department. Each sees only its own section (plus Notifications and Settings).
-- Super Admin keeps everything; Management additionally gets read access to every department section.
begin;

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

commit;
