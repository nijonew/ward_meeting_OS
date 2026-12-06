-- Run in a disposable PostgreSQL database.
\set ON_ERROR_STOP on
begin;

create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.people (id uuid primary key, profile_id uuid);
create table public.callings (id uuid primary key, current_holder_id uuid, active boolean);
create table public.calling_features (calling_id uuid, feature_key text);
create table public.meeting_types (id uuid primary key, slug text);
create table public.meetings (id uuid primary key, meeting_type_id uuid, stage text);
create table public.sacrament_rabnm_planning (
  id uuid primary key default gen_random_uuid(), type text not null, detail text, event_date date,
  planned_meeting_date date, baby_name text, announced_meeting_id uuid references public.meetings(id),
  updated_at timestamptz default now()
);
create table public.sacrament_rabnm_planning_people (
  rabnm_planning_id uuid references public.sacrament_rabnm_planning(id) on delete cascade,
  person_id uuid references public.people(id)
);
create table public.sacrament_rabnm (
  id uuid primary key default gen_random_uuid(), meeting_id uuid references public.meetings(id),
  type text, detail text, event_date date, baby_name text, sort_order integer,
  rabnm_planning_id uuid references public.sacrament_rabnm_planning(id)
);
create table public.sacrament_rabnm_people (
  rabnm_id uuid references public.sacrament_rabnm(id), person_id uuid references public.people(id)
);

grant usage on schema auth to authenticated;
grant select on all tables in schema public to authenticated;
grant update on public.meetings to authenticated;
grant insert, update, delete on public.sacrament_rabnm_planning, public.sacrament_rabnm_planning_people,
  public.sacrament_rabnm, public.sacrament_rabnm_people to authenticated;

insert into public.people values ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000011');
insert into public.callings values ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000010', true);
insert into public.calling_features values ('00000000-0000-4000-8000-000000000012', 'sacrament_rabnm');
insert into public.meeting_types values ('00000000-0000-4000-8000-000000000020', 'sacrament-meeting');
insert into public.meetings values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000020', 'planning'),
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000020', 'planning'),
  ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000020', 'archived');

\ir ../../123_atomic_recognition_planning.sql

set local role authenticated;
do $$
declare
  meeting uuid := '00000000-0000-4000-8000-000000000001';
  other uuid := '00000000-0000-4000-8000-000000000002';
  archived uuid := '00000000-0000-4000-8000-000000000003';
  person uuid := '00000000-0000-4000-8000-000000000010';
  planned uuid;
begin
  begin
    perform public.edit_rabnm_plan('create', p_type => 'recognition');
    raise exception 'missing grant was accepted';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000011', true);
  begin
    perform public.edit_rabnm_plan('create', p_type => 'recognition', p_person_ids => array[other]);
    raise exception 'bad person was accepted';
  exception when foreign_key_violation then null;
  end;
  if exists (select 1 from public.sacrament_rabnm_planning) then
    raise exception 'failed people insert left a partial queue row';
  end if;

  planned := public.edit_rabnm_plan('create', p_type => 'baby_blessing', p_baby_name => 'Fixture baby', p_person_ids => array[person, person]);
  begin
    perform public.edit_rabnm_plan('place', planned, archived);
    raise exception 'archived meeting was edited';
  exception when insufficient_privilege then null;
  end;
  perform public.edit_rabnm_plan('place', planned, meeting);
  perform public.edit_rabnm_plan('place', planned, meeting);
  if (select count(*) from public.sacrament_rabnm where meeting_id = meeting and baby_name = 'Fixture baby') <> 1
    or (select count(*) from public.sacrament_rabnm_people where person_id = person) <> 1 then
    raise exception 'placement did not copy the baby and people once';
  end if;
  begin
    perform public.edit_rabnm_plan('return', planned, other);
    raise exception 'a different meeting returned the item';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.edit_rabnm_plan('remove', planned);
    raise exception 'assigned item was removed';
  exception when invalid_parameter_value then null;
  end;
  perform public.edit_rabnm_plan('return', planned, meeting);
  if (select announced_meeting_id from public.sacrament_rabnm_planning where id = planned) is not null
    or exists (select 1 from public.sacrament_rabnm where rabnm_planning_id = planned)
    or exists (select 1 from public.sacrament_rabnm_people) then
    raise exception 'return left meeting data behind';
  end if;
  perform public.edit_rabnm_plan('remove', planned);
  if exists (select 1 from public.sacrament_rabnm_planning_people where rabnm_planning_id = planned) then
    raise exception 'removal left people behind';
  end if;
end
$$;

rollback;
