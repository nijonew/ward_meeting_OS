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
create table meetings(id uuid primary key default gen_random_uuid(), meeting_type_id uuid references meeting_types, date date, stage text, cancelled boolean default false);
create table meeting_elements(id uuid primary key default gen_random_uuid(), key text);
create table meeting_planned_elements(id uuid primary key default gen_random_uuid(), meeting_id uuid references meetings, element_id uuid references meeting_elements, sort_order integer);
create table announcements(id uuid primary key default gen_random_uuid(), title text, status text, where_announced text,
  start_date date, end_date date, start_time time, end_time time, recurrence text);
create table sacrament_announcement_pulls(announcement_id uuid references announcements, meeting_id uuid references meetings,
  planned_element_id uuid references meeting_planned_elements on delete cascade, sort_order integer,
  unique(announcement_id,meeting_id));
create table sacrament_announcement_exclusions(announcement_id uuid references announcements, meeting_id uuid references meetings,
  unique(announcement_id,meeting_id));
grant usage on schema public,auth to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;

create function public.lock_sacrament_planning_meeting(p_meeting_id uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare type_id uuid;
begin
  if not exists (
    select 1 from public.people as person join public.callings as calling on calling.current_holder_id=person.id
    join public.calling_features as grant_row on grant_row.calling_id=calling.id
    where person.profile_id=auth.uid() and calling.active and grant_row.feature_key='sacrament_planning'
  ) then raise insufficient_privilege; end if;
  select meeting.meeting_type_id into type_id from public.meetings as meeting
    join public.meeting_types as mt on mt.id=meeting.meeting_type_id
    where meeting.id=p_meeting_id and mt.slug='sacrament-meeting' and meeting.stage<>'archived' for update of meeting;
  if not found then raise insufficient_privilege; end if;
  return type_id;
end;
$$;

\ir ../../133_atomic_sacrament_announcements.sql

set role authenticated;
do $test$
declare
  actor uuid := gen_random_uuid();
  planner uuid;
  calling_id uuid;
  sacrament uuid;
  meeting_one uuid;
  meeting_two uuid;
  historical uuid;
  element uuid;
  block_one uuid;
  block_two uuid;
  different_meeting_block uuid;
  history_block uuid;
  recurring uuid;
  one_day uuid;
  manual_first uuid;
  manual_second uuid;
  expired uuid;
  today date := (now() at time zone 'America/Denver')::date;
begin
  insert into people(profile_id) values(actor) returning id into planner;
  insert into callings(current_holder_id) values(planner) returning id into calling_id;
  insert into calling_features values(calling_id,'sacrament_planning');
  insert into meeting_types(slug) values('sacrament-meeting') returning id into sacrament;
  insert into meetings(meeting_type_id,date,stage) values(sacrament,today+2,'planning') returning id into meeting_one;
  insert into meetings(meeting_type_id,date,stage) values(sacrament,today+9,'planning') returning id into meeting_two;
  insert into meetings(meeting_type_id,date,stage) values(sacrament,today-1,'archived') returning id into historical;
  insert into meeting_elements(key) values('announcements') returning id into element;
  insert into meeting_planned_elements(meeting_id,element_id,sort_order) values(meeting_one,element,10) returning id into block_one;
  insert into meeting_planned_elements(meeting_id,element_id,sort_order) values(meeting_one,element,20) returning id into block_two;
  insert into meeting_planned_elements(meeting_id,element_id,sort_order) values(historical,element,10) returning id into history_block;
  insert into announcements(title,status,where_announced,start_date,recurrence)
    values('Weekly community class','pending','Ward email, Sacrament Meeting',today,'weekly') returning id into recurring;
  insert into announcements(title,status,where_announced,start_date)
    values('One date','published','Sacrament Meeting',today+2) returning id into one_day;
  insert into announcements(title,status,where_announced) values('Manual first','published','Ward email') returning id into manual_first;
  insert into announcements(title,status,where_announced) values('Manual second','published','Ward email') returning id into manual_second;
  insert into announcements(title,status,where_announced,start_date)
    values('Expired','published','Sacrament Meeting',today-1) returning id into expired;

  begin
    perform edit_sacrament_announcements(meeting_one,'add',block_two,manual_first);
    raise exception 'Unsigned-in edit succeeded';
  exception when insufficient_privilege then null;
  end;
  perform set_config('test.user',actor::text,true);
  update announcements set status='published' where id=recurring;
  if not exists (select 1 from sacrament_announcement_pulls where planned_element_id=block_one and announcement_id=recurring)
    or not exists (select 1 from sacrament_announcement_pulls where planned_element_id=block_one and announcement_id=one_day)
    or exists (select 1 from sacrament_announcement_pulls where announcement_id=expired)
  then raise exception 'Publication or active windows did not reconcile the first block'; end if;

  insert into meeting_planned_elements(meeting_id,element_id,sort_order) values(meeting_two,element,10) returning id into different_meeting_block;
  if not exists (select 1 from sacrament_announcement_pulls where planned_element_id=different_meeting_block and announcement_id=recurring)
    or exists (select 1 from sacrament_announcement_pulls where planned_element_id=different_meeting_block and announcement_id=one_day)
  then raise exception 'Creating a later block missed the recurring announcement or repeated a one-off'; end if;

  perform edit_sacrament_announcements(meeting_one,'remove',block_one,recurring);
  update announcements set status='published' where id=recurring;
  if exists (select 1 from sacrament_announcement_pulls where meeting_id=meeting_one and announcement_id=recurring)
    or not exists (select 1 from sacrament_announcement_pulls where meeting_id=meeting_two and announcement_id=recurring)
  then raise exception 'A deliberate removal was undone or affected another meeting'; end if;
  perform edit_sacrament_announcements(meeting_one,'add',block_two,recurring);
  if exists (select 1 from sacrament_announcement_exclusions where meeting_id=meeting_one and announcement_id=recurring)
    or not exists (select 1 from sacrament_announcement_pulls where planned_element_id=block_two and announcement_id=recurring)
  then raise exception 'Manual re-add did not override the exclusion'; end if;

  perform edit_sacrament_announcements(meeting_one,'add',block_two,manual_first);
  perform edit_sacrament_announcements(meeting_one,'add',block_two,manual_second);
  begin
    perform edit_sacrament_announcements(meeting_one,'reorder',block_two,p_expected=>array[manual_first,manual_second],
      p_order=>array[manual_second,manual_first]);
    raise exception 'Stale reorder succeeded';
  exception when serialization_failure then null;
  end;
  perform edit_sacrament_announcements(meeting_one,'reorder',block_two,
    p_expected=>array[recurring,manual_first,manual_second],p_order=>array[manual_second,manual_first,recurring]);
  if (select sort_order from sacrament_announcement_pulls where planned_element_id=block_two and announcement_id=manual_second) <> 10
  then raise exception 'Reorder did not persist'; end if;

  insert into sacrament_announcement_pulls values(recurring,historical,history_block,10);
  update announcements set status='archived' where id=recurring;
  if (select count(*) from sacrament_announcement_pulls where announcement_id=recurring) <> 1 or
    not exists (select 1 from sacrament_announcement_pulls where announcement_id=recurring and meeting_id=historical)
  then raise exception 'Archiving an announcement changed meeting history'; end if;
end;
$test$;
rollback;
