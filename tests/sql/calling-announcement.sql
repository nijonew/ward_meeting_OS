\set ON_ERROR_STOP on
begin;

create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
create table people(id uuid primary key default gen_random_uuid(), profile_id uuid);
create table callings(id uuid primary key default gen_random_uuid(), current_holder_id uuid references people, active boolean default true);
create table calling_features(calling_id uuid references callings, feature_key text);
create table meeting_types(id uuid primary key default gen_random_uuid(), slug text);
create table meetings(id uuid primary key default gen_random_uuid(), meeting_type_id uuid references meeting_types, stage text default 'planning', date date default current_date+2, cancelled bool default false);
create table calling_planning(id uuid primary key default gen_random_uuid(), calling_id uuid references callings, announced_meeting_id uuid references meetings, calling_status text not null, release_status text not null, candidate_person_ids uuid[], release_person_id uuid references people, updated_at timestamptz);
create table sacrament_rabnm(id uuid primary key default gen_random_uuid(), meeting_id uuid references meetings, type text, calling_id uuid references callings, calling_planning_id uuid references calling_planning, sort_order int);
create table sacrament_rabnm_people(rabnm_id uuid references sacrament_rabnm, person_id uuid references people);
create table calling_planning_meeting_exclusions(calling_planning_id uuid, meeting_id uuid, side text);
grant usage on schema public,auth to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;

\ir ../../127_atomic_calling_announcement.sql

set role authenticated;
do $test$
declare
  actor uuid := gen_random_uuid();
  holder uuid;
  candidate uuid;
  calling_id uuid;
  grant_id uuid;
  type_id uuid;
  meeting_id uuid;
  cancelled_id uuid;
  change_id uuid;
begin
  insert into people(profile_id) values(actor) returning id into holder;
  insert into people default values returning id into candidate;
  insert into callings(current_holder_id) values(holder) returning id into calling_id;
  insert into callings(current_holder_id) values(holder) returning id into grant_id;
  insert into calling_features values(grant_id,'calling_planning');
  insert into meeting_types(slug) values('sacrament-meeting') returning id into type_id;
  insert into meetings(meeting_type_id) values(type_id) returning id into meeting_id;
  insert into meetings(meeting_type_id,cancelled) values(type_id,true) returning id into cancelled_id;
  insert into calling_planning(calling_id,calling_status,release_status,candidate_person_ids,release_person_id)
    values(calling_id,'to_announce','to_announce',array[gen_random_uuid()],holder) returning id into change_id;
  insert into calling_planning_meeting_exclusions values(change_id,meeting_id,'release'),(change_id,meeting_id,'new_calling');

  begin
    perform announce_calling_change(change_id,meeting_id);
    raise exception 'Anonymous request succeeded';
  exception when insufficient_privilege then null;
  end;
  perform set_config('test.user',actor::text,true);
  begin
    perform announce_calling_change(change_id,cancelled_id);
    raise exception 'Cancelled meeting accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform announce_calling_change(change_id,meeting_id);
    raise exception 'Missing person accepted';
  exception when foreign_key_violation then null;
  end;
  if (select count(*) from sacrament_rabnm) <> 0 or
     (select count(*) from calling_planning_meeting_exclusions) <> 2 or
     (select announced_meeting_id from calling_planning where id=change_id) is not null then
    raise exception 'Failed placement was partially committed';
  end if;
  update calling_planning set candidate_person_ids=array[candidate] where id=change_id;
  perform announce_calling_change(change_id,meeting_id);
  perform announce_calling_change(change_id,meeting_id);
  if (select count(*) from sacrament_rabnm) <> 2 or
     (select count(*) from sacrament_rabnm_people) <> 2 or
     (select count(*) from calling_planning_meeting_exclusions) <> 0 or
     (select release_status from calling_planning where id=change_id) <> 'complete' or
     (select announced_meeting_id from calling_planning where id=change_id) <> meeting_id or
     (select current_holder_id from callings where id=calling_id) is not null then
    raise exception 'Placement or retry produced inconsistent data';
  end if;
end;
$test$;

rollback;
