-- Marketing & Tender: "client requirement" (after type of work) and "expected project cost" (last column).
-- HR section: new permission hr.view (Staff Data, Vehicles, Assets pages).

alter table "proj-dashboard-tenders"
  add column client_requirement       text not null default 'design'
      check (client_requirement in ('design','drawing','quotation_boq','other')),
  add column client_requirement_other text,
  add column expected_cost            numeric(15,2) check (expected_cost is null or expected_cost >= 0),
  add constraint chk_tender_requirement_other
      check (client_requirement <> 'other' or length(trim(coalesce(client_requirement_other, ''))) > 0);

insert into "proj-dashboard-permissions" (code, name, description, group_name) values
 ('hr.view', 'View HR section', 'Open the HR pages (Staff Data, Vehicles, Assets)', 'HR')
on conflict (code) do nothing;
