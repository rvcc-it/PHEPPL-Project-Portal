-- 0019: work progress (0/25/50/75/100 %) of each Design / Production action stage. A Submitted stage is always 100 %; a stage reset to Pending starts at 0 %.
begin;

alter table "proj-dashboard-tender-stages" add column if not exists progress smallint not null default 0;
alter table "proj-dashboard-tender-stages" drop constraint if exists "proj-dashboard-tender-stages_progress_check";
alter table "proj-dashboard-tender-stages" add constraint "proj-dashboard-tender-stages_progress_check" check (progress in (0, 25, 50, 75, 100));

update "proj-dashboard-tender-stages" set progress = 100 where status = 'submitted';

create or replace function app_stage_progress() returns trigger language plpgsql as $$
begin
  if new.status = 'submitted' then
    new.progress := 100;
  elsif tg_op = 'UPDATE' and new.status = 'pending' and old.status <> 'pending' then
    new.progress := 0;
  end if;
  return new;
end $$;

drop trigger if exists trg_stage_progress on "proj-dashboard-tender-stages";
create trigger trg_stage_progress before insert or update on "proj-dashboard-tender-stages"
  for each row execute function app_stage_progress();

commit;
