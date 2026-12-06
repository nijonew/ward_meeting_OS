\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role;
create table youth_activities(
  activity_date date, activity_time time, title text, group_name text, planning_group text, status text,
  confirmed boolean, cancelled boolean, cancellation_note text
);
create function require_people_admin_feature(key text) returns void language plpgsql as $$
begin
  if current_setting('fixture.grant',true) is distinct from key then raise insufficient_privilege; end if;
end;
$$;
grant usage on schema public to authenticated, service_role;
grant select,insert,update on youth_activities to authenticated, service_role;
\ir ../../142_youth_activity_scheduled_inserts.sql

set role authenticated;
do $test$
begin
  begin
    perform insert_missing_youth_activities('[]');
    raise exception 'Missing permission accepted';
  exception when insufficient_privilege then null;
  end;
end;
$test$;

set role service_role;
do $test$
declare
  combined jsonb := '[{"activity_date":"2099-06-03","group_name":"Combined YM","title":"Existing combined plan","status":"draft"}]';
  placeholders jsonb := '[
    {"activity_date":"2099-06-03","group_name":"Deacons","title":"TBD","status":"published","covered_by":["Combined YM","Combined YM/YW"]},
    {"activity_date":"2099-06-03","group_name":"Young Women 12-13","title":"TBD","status":"published","covered_by":["Combined YW","Combined YM/YW"]},
    {"activity_date":"2099-06-03","group_name":"Young Women 12-13","title":"TBD","status":"published","covered_by":["Combined YW","Combined YM/YW"]}
  ]';
begin
  if insert_missing_youth_activities(combined) <> 1 or insert_missing_youth_activities(placeholders) <> 1
    or insert_missing_youth_activities(combined) <> 0 or insert_missing_youth_activities(placeholders) <> 0 then
    raise exception 'Generation did not preserve existing coverage or was not retry-safe';
  end if;
  if (select count(*) from youth_activities) <> 2 or exists (select 1 from youth_activities where group_name='Deacons')
    or not exists (select 1 from youth_activities where title='Existing combined plan' and status='draft') then
    raise exception 'Generation changed an existing plan or created a competing placeholder';
  end if;
end;
$test$;
rollback;
