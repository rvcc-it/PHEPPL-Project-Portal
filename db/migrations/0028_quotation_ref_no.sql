-- 0028: quotation reference number on the Marketing & Tender record.
begin;
alter table "proj-dashboard-tenders" add column if not exists quotation_ref_no text check (quotation_ref_no is null or char_length(quotation_ref_no) <= 100);
commit;
