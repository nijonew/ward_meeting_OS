\set ON_ERROR_STOP on
begin;

create role anon;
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
create table calling_planning_meeting_exclusions(calling_planning_id uuid, meeting_id uuid, side text, primary key(calling_planning_id, meeting_id, side));
grant usage on schema public,auth to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;


create function require_people_admin_feature(key text) returns void language plpgsql as $$
begin
  if not (key = any(string_to_array(coalesce(current_setting('test.grants',true), ''), ','))) then raise insufficient_privilege; end if;
end;
$$;
\ir ../../136_ward_business_callings.sql

set role authenticated;
do $test$
declare
  holder uuid;
  candidate uuid;
  calling uuid;
  type_id uuid;
  meeting uuid;
  cancelled uuid;
  plan uuid;
  release_item uuid;
  calling_item uuid;
begin
  insert into people default values returning id into holder;
  insert into people default values returning id into candidate;
  insert into callings(current_holder_id) values(holder) returning id into calling;
  insert into meeting_types(slug) values('sacrament-meeting') returning id into type_id;
  insert into meetings(meeting_type_id) values(type_id) returning id into meeting;
  insert into meetings(meeting_type_id,cancelled) values(type_id,true) returning id into cancelled;
  insert into calling_planning(calling_id,calling_status,release_status,candidate_person_ids,release_person_id)
    values(calling,'discussing','to_announce',array[candidate],holder) returning id into plan;

  perform set_config('test.grants','sacrament_planning',true);
  begin
    perform edit_ward_business_calling(meeting,plan,'new_calling','place',candidate);
    raise exception 'Missing Ward Business grant accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('test.grants','sacrament_planning,sacrament_rabnm',true);
  begin
    perform edit_ward_business_calling(cancelled,plan,'new_calling','place',candidate);
    raise exception 'Cancelled meeting accepted';
  exception when no_data_found then null;
  end;
  begin
    perform edit_ward_business_calling(meeting,plan,'new_calling','place',holder);
    raise exception 'Stale candidate accepted';
  exception when serialization_failure then null;
  end;
  perform edit_ward_business_calling(meeting,plan,'new_calling','place',candidate);
  perform edit_ward_business_calling(meeting,plan,'new_calling','place',candidate);
  perform edit_ward_business_calling(meeting,plan,'release','place',holder);
  select id into strict calling_item from sacrament_rabnm where calling_planning_id=plan and type='new_calling';
  select id into strict release_item from sacrament_rabnm where calling_planning_id=plan and type='release';
  if (select count(*) from sacrament_rabnm_people) <> 2
    or (select calling_status from calling_planning where id=plan) <> 'discussing'
    or (select release_status from calling_planning where id=plan) <> 'complete'
  then raise exception 'Placement changed the wrong status or duplicated people'; end if;

  perform edit_ward_business_calling(meeting,plan,'release','return',p_item_id=>release_item);
  if (select announced_meeting_id from calling_planning where id=plan) is distinct from meeting
    or (select release_status from calling_planning where id=plan) <> 'to_announce'
    or not exists (select 1 from calling_planning_meeting_exclusions where calling_planning_id=plan and side='release')
  then raise exception 'Removing a release affected the linked calling'; end if;

  perform edit_ward_business_calling(meeting,plan,'new_calling','return',p_item_id=>calling_item);
  if exists (select 1 from sacrament_rabnm_people)
    or (select announced_meeting_id from calling_planning where id=plan) is not null
  then raise exception 'Returning the last row left the plan assigned'; end if;
end;
$test$;
rollback;
