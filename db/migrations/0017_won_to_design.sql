-- 0017: every Won record belongs with Design (which sends it on to Production). Records already sent to Production are left alone.
begin;
update "proj-dashboard-tenders" set current_department = 'design'
 where status = 'won' and current_department = 'marketing' and sent_to_production_at is null;
commit;
