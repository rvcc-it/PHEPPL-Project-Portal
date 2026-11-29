-- 0011: quotation amount quoted at each meeting (1st quotation, 2nd quotation, ...), parallel to meeting_dates.
begin;

alter table "proj-dashboard-tenders"
  add column if not exists meeting_amounts jsonb not null default '[]'::jsonb;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'chk_tender_meeting_amounts') then
    alter table "proj-dashboard-tenders"
      add constraint chk_tender_meeting_amounts check (jsonb_typeof(meeting_amounts) = 'array');
  end if;
end $$;


commit;
