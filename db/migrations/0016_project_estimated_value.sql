-- 0016: editable "estimated value" of a project (starts from the tender's expected cost for projects created from a Won tender).
begin;
alter table "proj-dashboard-projects"
  add column if not exists estimated_value numeric(16,2) check (estimated_value is null or estimated_value >= 0);
update "proj-dashboard-projects" p set estimated_value = t.expected_cost
  from "proj-dashboard-tenders" t where t.id = p.tender_id and p.estimated_value is null;
commit;
