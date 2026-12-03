-- 0020: monthly salary and other expenses per employee (the total is calculated, never stored).
begin;
alter table "proj-dashboard-staff" add column if not exists salary numeric(14,2) check (salary is null or salary >= 0);
alter table "proj-dashboard-staff" add column if not exists other_expenses numeric(14,2) check (other_expenses is null or other_expenses >= 0);
commit;
