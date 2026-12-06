-- Run in a disposable PostgreSQL database.
\set ON_ERROR_STOP on
begin;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.people (id uuid primary key, profile_id uuid);
create table public.callings (id uuid primary key, current_holder_id uuid, active boolean);
create table public.calling_features (calling_id uuid, feature_key text);
create table public.youth_activities (
  id uuid primary key default gen_random_uuid(), activity_date date not null, activity_time time, title text not null,
  group_name text not null, location text, development_category text, planning_group text, youth_lead text,
  advisor_lead text, notes text, confirmed boolean default false, status text, cancelled boolean default false
);
grant usage on schema auth to authenticated;
grant select on all tables in schema public to authenticated;
grant insert, update, delete on public.youth_activities to authenticated;
insert into public.people values ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000011');
insert into public.callings values ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000010', true);
insert into public.calling_features values ('00000000-0000-4000-8000-000000000012', 'youth_activity_planning');

\ir ../../126_atomic_youth_activity_edits.sql

create function public.block_fixture_copy() returns trigger language plpgsql as $$
begin
  if current_setting('wardos.fixture_fail_copy', true) = 'yes' and new.group_name = 'Builders of Faith' then
    raise check_violation using message = 'Fixture rejected a class copy.';
  end if;
  return new;
end;
$$;
create trigger fixture_copy before insert or update on public.youth_activities
  for each row execute function public.block_fixture_copy();

set local role authenticated;
do $$
declare
  combined_id uuid;
  source_fixture jsonb := '[{"action":"add","patch":{"title":"Shared activity","group_name":"Combined YM/YW","activity_date":"2026-12-09"}}]';
begin
  begin
    perform public.save_youth_activity_batch(source_fixture);
    raise exception 'a caller without a grant could save';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000011', true);
  perform set_config('wardos.fixture_fail_copy', 'yes', true);
  begin
    perform public.save_youth_activity_batch(source_fixture);
    raise exception 'copy failure did not fail the batch';
  exception when check_violation then null;
  end;
  if exists (select 1 from public.youth_activities) then
    raise exception 'copy failure left partial rows';
  end if;

  perform set_config('wardos.fixture_fail_copy', 'no', true);
  perform public.save_youth_activity_batch(source_fixture);
  if (select count(*) from public.youth_activities) <> 7 then raise exception 'six copies were expected'; end if;
  select id into strict combined_id from public.youth_activities where group_name = 'Combined YM/YW';
  update public.youth_activities set cancelled = true, confirmed = true where group_name = 'Deacons';

  begin
    perform public.save_youth_activity_batch(jsonb_build_array(jsonb_build_object(
      'action', 'class-save', 'class', 'Deacons', 'id', combined_id, 'patch', jsonb_build_object('activity_date', '2026-12-09', 'title', 'Stale')
    )));
    raise exception 'a stale Combined source could replace an individual assignment';
  exception when serialization_failure then null;
  end;

  perform public.save_youth_activity_batch(jsonb_build_array(jsonb_build_object(
    'action', 'edit', 'id', combined_id, 'patch', jsonb_build_object('title', 'Updated shared activity')
  )));
  if not exists (select 1 from public.youth_activities where group_name = 'Deacons' and title = 'Updated shared activity' and confirmed and cancelled) then
    raise exception 'copy lost individual lifecycle flags';
  end if;

  begin
    perform public.save_youth_activity_batch(jsonb_build_array(jsonb_build_object('action', 'class-delete', 'class', 'Deacons', 'id', combined_id)));
    raise exception 'a class could delete a shared activity';
  exception when invalid_parameter_value then null;
  end;
end
$$;
rollback;
