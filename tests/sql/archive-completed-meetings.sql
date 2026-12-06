\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role;
create table meetings(id uuid primary key default gen_random_uuid(), date date, stage text default 'planning', cancelled boolean default false);
create table meeting_element_notes(meeting_id uuid);
create table sacrament_music(meeting_id uuid);
create table sacrament_speakers_adults(meeting_id uuid);
create table sacrament_speakers_youth(meeting_id uuid);
create table sacrament_rabnm(meeting_id uuid);
create table agenda_items(meeting_id uuid);
create table meeting_action_items(meeting_id uuid);
create table council_notes(meeting_id uuid);
create table bishopric_minutes(meeting_id uuid);
grant usage on schema public to authenticated, service_role;
grant select,insert,update on all tables in schema public to service_role;
\ir ../../062_meetings_with_real_activity_function.sql
\ir ../../143_archive_completed_meetings.sql

set role authenticated;
do $test$
begin
  begin
    perform archive_completed_meetings();
    raise exception 'A regular account ran the archive job';
  exception when insufficient_privilege then null;
  end;
end;
$test$;

set role service_role;
do $test$
declare
  today date := (now() at time zone 'America/Denver')::date;
  completed uuid;
  cancelled_meeting uuid;
  empty_meeting uuid;
  today_meeting uuid;
begin
  insert into meetings(date) values(today-1) returning id into completed;
  insert into meetings(date,cancelled) values(today-1,true) returning id into cancelled_meeting;
  insert into meetings(date) values(today-1) returning id into empty_meeting;
  insert into meetings(date,cancelled) values(today,true) returning id into today_meeting;
  insert into council_notes values(completed),(today_meeting);
  if archive_completed_meetings() <> 2 or archive_completed_meetings() <> 0 then
    raise exception 'Unexpected archive result or retry';
  end if;
  if (select count(*) from meetings where id in (completed,cancelled_meeting) and stage='archived') <> 2
    or (select count(*) from meetings where id in (empty_meeting,today_meeting) and stage='planning') <> 2 then
    raise exception 'The wrong meetings were archived';
  end if;
end;
$test$;
rollback;
