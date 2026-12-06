\set ON_ERROR_STOP on
begin;

create role anon;
create role authenticated;
create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
create table people(id uuid primary key default gen_random_uuid(), profile_id uuid, active boolean default true, archived_at timestamptz);
create table callings(id uuid primary key default gen_random_uuid(), current_holder_id uuid references people, active boolean default true);
create table calling_features(calling_id uuid references callings, feature_key text);
create table meeting_types(id uuid primary key default gen_random_uuid(), slug text);
create table meetings(id uuid primary key default gen_random_uuid(), meeting_type_id uuid references meeting_types, stage text default 'planning', date date default current_date+2, cancelled bool default false);
create table calling_planning(id uuid primary key default gen_random_uuid(), calling_id uuid references callings, announced_meeting_id uuid references meetings, calling_status text not null, release_status text not null, candidate_person_ids uuid[], release_person_id uuid references people, updated_at timestamptz);
create table sacrament_rabnm(id uuid primary key default gen_random_uuid(), meeting_id uuid references meetings, type text, calling_id uuid references callings, calling_planning_id uuid references calling_planning, sort_order int);
create table sacrament_rabnm_people(rabnm_id uuid references sacrament_rabnm, person_id uuid references people);
create table calling_planning_meeting_exclusions(calling_planning_id uuid, meeting_id uuid, side text);
grant usage on schema public,auth to authenticated, service_role;
grant select,insert,update,delete on all tables in schema public to authenticated, service_role;


\ir ../../137_schedule_ready_calling_changes.sql

set role authenticated;
do $test$
begin
  begin
    perform place_ready_calling_changes();
    raise exception 'An ordinary account ran the job';
  exception when insufficient_privilege then null;
  end;
end;
$test$;

set role service_role;
do $test$
declare
  holder uuid;
  candidate uuid;
  inactive uuid;
  calling uuid;
  type_id uuid;
  next_meeting uuid;
  later_meeting uuid;
  plan uuid;
  invalid_plan uuid;
  today date := (now() at time zone 'America/Denver')::date;
begin
  if place_ready_calling_changes() <> 0 then raise exception 'No meeting should be a no-op'; end if;
  insert into people default values returning id into holder;
  insert into people default values returning id into candidate;
  insert into people(active) values(false) returning id into inactive;
  insert into callings(current_holder_id) values(holder) returning id into calling;
  insert into meeting_types(slug) values('sacrament-meeting') returning id into type_id;
  insert into meetings(meeting_type_id,date,stage,cancelled) values
    (type_id,today-1,'planning',false),
    (type_id,today,'archived',false),
    (type_id,today+1,'planning',true);
  insert into meetings(meeting_type_id,date) values(type_id,today+2) returning id into next_meeting;
  insert into meetings(meeting_type_id,date) values(type_id,today+9) returning id into later_meeting;
  insert into calling_planning(calling_id,calling_status,release_status,candidate_person_ids,release_person_id)
    values(calling,'to_announce','to_announce',array[candidate],holder) returning id into plan;
  insert into calling_planning(calling_id,calling_status,release_status,candidate_person_ids,release_person_id)
    values(calling,'to_announce','to_announce',array[holder,candidate],inactive) returning id into invalid_plan;
  insert into calling_planning_meeting_exclusions values(plan,next_meeting,'release');

  if place_ready_calling_changes() <> 1 then raise exception 'Only the eligible, unexcluded side should be added'; end if;
  if place_ready_calling_changes() <> 0 then raise exception 'The retry duplicated entries'; end if;
  if not exists (
    select 1 from sacrament_rabnm join sacrament_rabnm_people on rabnm_id = id
    where meeting_id = next_meeting and calling_planning_id = plan and type = 'new_calling' and person_id = candidate
  ) then raise exception 'The next eligible meeting did not receive the calling'; end if;

  update meetings set stage = 'archived' where id = next_meeting;
  if place_ready_calling_changes() <> 2 then raise exception 'Pending sides should roll into the next week'; end if;
  if (select count(*) from sacrament_rabnm where meeting_id = later_meeting) <> 2
    or (select announced_meeting_id from calling_planning where id = plan) is distinct from later_meeting
    or (select release_status from calling_planning where id = plan) <> 'to_announce'
    or (select calling_status from calling_planning where id = plan) <> 'to_announce'
    or exists (select 1 from sacrament_rabnm where calling_planning_id = invalid_plan)
  then raise exception 'The job changed status, ignored eligibility, or wrote to the wrong meeting'; end if;
end;
$test$;
rollback;
