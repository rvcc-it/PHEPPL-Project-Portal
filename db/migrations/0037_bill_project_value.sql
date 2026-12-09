-- 0037: "Project value" on Project Bills = the Marketing & Tender contract value (latest quotation amount);
-- falls back to the project's estimated value, then the tender's expected cost, when no quotation amount exists.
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
    select p.id, p.code, p.name, p.client_name,
           coalesce(
             (select e.value::numeric from jsonb_array_elements_text(t.meeting_amounts) with ordinality e(value, n)
               where e.n <= t.meetings_count and e.value <> '' and e.value::numeric > 0 order by e.n desc limit 1),
             p.estimated_value, t.expected_cost)
      from "proj-dashboard-projects" p join "proj-dashboard-tenders" t on t.id = p.tender_id
     where p.deleted_at is null and p.is_archived = false and (v_acc or app_can_view_project(p.id));
end $$;
commit;
