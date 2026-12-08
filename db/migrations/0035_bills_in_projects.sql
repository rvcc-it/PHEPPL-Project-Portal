-- 0035: Project Bill moves from Purchases to the project page (Projects section); Accounts keeps a read only view.
-- View: project.view_contract_value (on projects the user can see) or accounts.view / accounts.manage.
-- Edit: project.edit_contract_value on projects the user can edit.
begin;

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

commit;
