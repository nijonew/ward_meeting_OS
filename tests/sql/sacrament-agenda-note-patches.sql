\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create table meeting_types(id uuid primary key default gen_random_uuid(), slug text);
create table meetings(id uuid primary key default gen_random_uuid(), meeting_type_id uuid references meeting_types, stage text, cancelled boolean default false);
create table people(id uuid primary key default gen_random_uuid(), active boolean default true, archived_at timestamptz);
create table meeting_elements(id uuid primary key default gen_random_uuid(), key text, resolution_kind text);
create table meeting_templates(meeting_type_id uuid, format_key text, element_id uuid references meeting_elements);
create table meeting_planned_elements(meeting_id uuid, element_id uuid references meeting_elements);
create table sacrament_planning(meeting_id uuid, special_format text);
create table meeting_element_notes(meeting_id uuid, element_key text, person_id uuid references people, text_value text, updated_at timestamptz,
  primary key (meeting_id, element_key));
create function require_people_admin_feature(key text) returns void language plpgsql as $$
begin
  if current_setting('fixture.grant',true) is distinct from key then raise insufficient_privilege; end if;
end;
$$;
grant usage on schema public to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;

\ir ../../144_sacrament_agenda_note_patches.sql
\ir ../../148_sacrament_agenda_note_conflicts.sql

set role authenticated;
do $test$
declare
  sacrament uuid;
  meeting uuid;
  person uuid;
  note uuid;
begin
  insert into meeting_types(slug) values('sacrament-meeting') returning id into sacrament;
  insert into meetings(meeting_type_id,stage) values(sacrament,'planning') returning id into meeting;
  insert into people default values returning id into person;
  insert into meeting_elements(key,resolution_kind) values('devotional','person_and_text') returning id into note;
  insert into meeting_templates values(sacrament,'standard',note);
  insert into meeting_element_notes(meeting_id,element_key,person_id,text_value)
    values(meeting,'devotional',person,'Original note');
  begin
    perform patch_sacrament_agenda_notes(meeting,'[{"element_key":"devotional","text_value":"New note","expected_text_value":"Original note"}]');
    raise exception 'Missing planning grant accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('fixture.grant','sacrament_planning',true);
  perform patch_sacrament_agenda_notes(meeting,'[{"element_key":"devotional","text_value":"New note","expected_text_value":"Original note"}]');
  if (select person_id from meeting_element_notes where meeting_id=meeting) is distinct from person
    or (select text_value from meeting_element_notes where meeting_id=meeting) is distinct from 'New note' then
    raise exception 'Changing text altered the assigned person';
  end if;
  begin
    perform patch_sacrament_agenda_notes(meeting,'[
      {"element_key":"devotional","text_value":"Partial batch"},
      {"element_key":"unlisted","text_value":"Not on the agenda"}
    ]');
    raise exception 'Unlisted field was accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform patch_sacrament_agenda_notes(meeting,'[
      {"element_key":"devotional","text_value":"Overwritten note","expected_text_value":"Original note"}
    ]');
    raise exception 'Stale agenda note was accepted';
  exception when serialization_failure then null;
  end;
  perform patch_sacrament_agenda_notes(meeting,'[{"element_key":"devotional","person_id":null}]');
  if (select text_value from meeting_element_notes where meeting_id=meeting) is distinct from 'New note'
    or exists(select 1 from meeting_element_notes where meeting_id=meeting and person_id is not null) then
    raise exception 'Clearing the person affected the saved text or a failed batch was partially applied';
  end if;
  perform patch_sacrament_agenda_notes(meeting,'[{"element_key":"devotional","text_value":null}]');
  if exists(select 1 from meeting_element_notes where meeting_id=meeting) then
    raise exception 'Clearing the last value left an empty note';
  end if;
end;
$test$;
rollback;
