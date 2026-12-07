-- 0027: purchases also show in Accounts (Purchase Expenses, project by project). Accounts users get READ access to purchases;
-- only Purchases managers can change them.
begin;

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

commit;
