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
create table public.youth_class_teachers (person_id uuid, class_name text);
create table public.teaching_assignments (
  id uuid primary key default gen_random_uuid(),
  class_date date not null, class_name text not null, teacher_name text, topic text,
  cancelled boolean not null default false, cancellation_note text, notes text,
  updated_at timestamptz not null default now(), unique (class_date, class_name)
);
grant usage on schema auth to authenticated;
grant select on all tables in schema public to authenticated;
grant insert, update, delete on public.teaching_assignments to authenticated;
insert into public.people values ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000011');
insert into public.callings values ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000010', true);
insert into public.calling_features values ('00000000-0000-4000-8000-000000000012', 'teaching_schedule_deacons');
insert into public.youth_class_teachers values ('00000000-0000-4000-8000-000000000010', 'Elders Quorum');

\ir ../../124_atomic_teaching_schedule.sql

set local role authenticated;
do $$
declare
  fresh jsonb := '{"teacher_name":"Fixture teacher","topic":null,"cancelled":false,"cancellation_note":null,"notes":null}';
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000011', true);
  begin
    perform public.save_teaching_schedule('Relief Society', '[]');
    raise exception 'another class was writable';
  exception when insufficient_privilege then null;
  end;
  perform public.save_teaching_schedule('Elders Quorum', '[]');
  perform public.save_teaching_schedule('Deacons', jsonb_build_array(jsonb_build_object('date', '2026-12-13', 'expected', null, 'next', fresh)));
  update public.teaching_assignments set cancelled = true, cancellation_note = 'Weather' where class_date = '2026-12-13';
  begin
    perform public.save_teaching_schedule('Deacons', jsonb_build_array(
      jsonb_build_object('date', '2026-12-06', 'expected', null, 'next', fresh),
      jsonb_build_object('date', '2026-12-13', 'expected', fresh, 'next', null)
    ));
    raise exception 'stale deletion was accepted';
  exception when serialization_failure then null;
  end;
  if exists (select 1 from public.teaching_assignments where class_date = '2026-12-06') then
    raise exception 'earlier row survived a failed save';
  end if;
  if not exists (select 1 from public.teaching_assignments where class_date = '2026-12-13' and cancelled and cancellation_note = 'Weather') then
    raise exception 'fresh cancellation was lost';
  end if;
  perform public.save_teaching_schedule('Deacons', jsonb_build_array(jsonb_build_object(
    'date', '2026-12-13', 'expected', fresh || '{"cancelled":true,"cancellation_note":"Weather"}'::jsonb,
    'next', fresh || '{"cancelled":true,"cancellation_note":"Weather","notes":"Updated"}'::jsonb
  )));
  if not exists (select 1 from public.teaching_assignments where class_date = '2026-12-13' and notes = 'Updated') then
    raise exception 'fresh update failed';
  end if;
end
$$;
rollback;
