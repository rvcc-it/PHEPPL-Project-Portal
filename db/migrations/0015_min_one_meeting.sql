-- 0015: a record always has at least one meeting (the number of meetings starts from 1, never 0).
begin;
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
commit;
