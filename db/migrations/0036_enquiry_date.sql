-- 0036: Tender Enquiries - date the enquiry was received (existing rows start from the day they were created).
begin;
alter table "proj-dashboard-tender-enquiries" add column if not exists enquiry_date date;
update "proj-dashboard-tender-enquiries" set enquiry_date = created_at::date where enquiry_date is null;
commit;
