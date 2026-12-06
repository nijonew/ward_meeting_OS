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
create table public.ward_events (event_date date, event_time time, title text, location text, status text);
grant usage on schema auth to authenticated;
grant select on all tables in schema public to authenticated;
grant insert on public.ward_events to authenticated;
insert into public.people values ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000011');
insert into public.callings values ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000010', true);
insert into public.calling_features values ('00000000-0000-4000-8000-000000000012', 'ward_event_planning');
insert into public.ward_events values ('2026-12-06', '10:00', 'Existing event', 'Original', 'draft');
\ir ../../125_atomic_ward_event_generation.sql

set local role authenticated;
do $$
declare
  candidates jsonb := '[
    {"event_date":"2026-12-06","title":"Existing event","event_time":"11:00","location":"Replacement"},
    {"event_date":"2026-12-13","title":"New event","event_time":"11:00","location":"Fixture"},
    {"event_date":"2026-12-13","title":"New event","event_time":"12:00","location":"Another rule"}
  ]';
begin
  begin
    perform public.generate_ward_event_rows(candidates);
    raise exception 'caller without a grant could generate';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000011', true);
  if public.generate_ward_event_rows(candidates) <> 1 or public.generate_ward_event_rows(candidates) <> 0 then
    raise exception 'generation duplicated a date and title';
  end if;
  if not exists (select 1 from public.ward_events where title = 'Existing event' and status = 'draft' and location = 'Original') then
    raise exception 'generation changed an existing event';
  end if;
  if not exists (select 1 from public.ward_events where title = 'New event' and status = 'published' and event_time = '11:00') then
    raise exception 'generated event is missing or chose the wrong overlapping rule';
  end if;
end
$$;
rollback;
