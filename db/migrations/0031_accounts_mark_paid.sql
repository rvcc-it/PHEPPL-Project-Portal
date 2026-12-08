-- 0031: Accounts can only switch a purchase / sub contract between Paid and Unpaid (nothing else).
-- Unpaid = 'delivered' (still an expense, still to be paid). Done through a function so Accounts needs no write access to the table.
begin;

create or replace function app_set_purchase_paid(p_id uuid, p_paid boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not app_has_perm('accounts.manage') then
    raise exception 'Permission denied: you cannot update payment status' using errcode = '42501';
  end if;
  update "proj-dashboard-purchases" set status = case when p_paid then 'paid' else 'delivered' end, updated_by = app_uid() where id = p_id;
end $$;
revoke all on function app_set_purchase_paid(uuid, boolean) from public;
grant execute on function app_set_purchase_paid(uuid, boolean) to app_authenticated;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function app_set_purchase_paid(uuid, boolean) from anon, authenticated;
  end if;
end $$;

commit;
