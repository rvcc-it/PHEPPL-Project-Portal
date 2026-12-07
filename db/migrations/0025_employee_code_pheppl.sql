-- 0025: employee numbers are now PHEPPL-001, PHEPPL-002 ... (were EMP-001). Existing employees are renumbered with the same digits.
begin;

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = '"proj-dashboard-staff"'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%emp_no%'
  loop
    execute format('alter table "proj-dashboard-staff" drop constraint %I', c.conname);
  end loop;
end $$;

update "proj-dashboard-staff" set emp_no = 'PHEPPL-' || substring(emp_no from '[0-9]+$') where emp_no like 'EMP-%';

alter table "proj-dashboard-staff" add constraint chk_staff_emp_no check (emp_no ~ '^PHEPPL-[0-9]{3,}$');

commit;
