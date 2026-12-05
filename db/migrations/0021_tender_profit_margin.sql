-- 0021: the profit margin (%) is entered on the record; the expected project cost is calculated from it
-- (cost = contract value x (1 - margin / 100), contract value = the latest quotation amount).
begin;
alter table "proj-dashboard-tenders" add column if not exists profit_margin numeric(6,2) check (profit_margin is null or (profit_margin >= -100 and profit_margin <= 100));

-- keep what is already there: margin implied by the stored cost and the latest quotation
update "proj-dashboard-tenders" t set profit_margin = round(((q.contract - t.expected_cost) / q.contract * 100)::numeric, 2)
  from (select t2.id, (select e.value::numeric from jsonb_array_elements_text(t2.meeting_amounts) with ordinality e(value, n)
                        where e.n <= t2.meetings_count and e.value <> '' and e.value::numeric > 0 order by e.n desc limit 1) as contract
          from "proj-dashboard-tenders" t2) q
 where q.id = t.id and q.contract is not null and t.expected_cost is not null and t.profit_margin is null
   and (q.contract - t.expected_cost) / q.contract * 100 between -100 and 100;
commit;
