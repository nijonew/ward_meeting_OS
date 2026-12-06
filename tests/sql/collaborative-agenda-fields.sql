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
create table bishopric_assignments(meeting_id uuid, role text, assigned_to_id uuid references people);
create table meeting_element_notes(meeting_id uuid, element_key text, person_id uuid references people, text_value text,
  primary key (meeting_id, element_key));
create function require_people_admin_feature(key text) returns void language plpgsql as $$
begin
  if current_setting('fixture.grant',true) is distinct from key then raise insufficient_privilege; end if;
end;
$$;
grant usage on schema public to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;
\ir ../../139_collaborative_agenda_fields.sql

set role authenticated;
do $test$
declare
  council uuid;
  meeting uuid;
  person uuid;
  note uuid;
  prayer uuid;
begin
  insert into meeting_types(slug) values('ward-council') returning id into council;
  insert into meetings(meeting_type_id,stage) values(council,'planning') returning id into meeting;
  insert into people default values returning id into person;
  insert into meeting_elements(key,resolution_kind) values('devotional','person_and_text') returning id into note;
  insert into meeting_elements(key,resolution_kind) values('opening_prayer','person_role') returning id into prayer;
  insert into meeting_templates values(council,null,note),(council,null,prayer);
  begin
    perform save_collaborative_agenda_field(meeting,'devotional',null,null,person,'Plan the lesson');
    raise exception 'Missing grant accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('fixture.grant','ward_council_planning',true);
  perform save_collaborative_agenda_field(meeting,'devotional',null,null,person,'Plan the lesson');
  perform save_collaborative_agenda_field(meeting,'devotional',null,null,person,'Plan the lesson');
  begin
    perform save_collaborative_agenda_field(meeting,'devotional',null,null,null,'Stale edit');
    raise exception 'Stale change accepted';
  exception when serialization_failure then null;
  end;
  if (select text_value from meeting_element_notes where meeting_id=meeting and element_key='devotional') <> 'Plan the lesson'
  then raise exception 'A retry or stale change affected the saved note'; end if;
  perform save_collaborative_agenda_field(meeting,'opening_prayer',null,null,person,null);
  if (select assigned_to_id from bishopric_assignments where meeting_id=meeting and role='opening_prayer') is distinct from person
  then raise exception 'Prayer assignment did not save'; end if;
  insert into meeting_planned_elements values(meeting,prayer);
  begin
    perform save_collaborative_agenda_field(meeting,'devotional',person,'Plan the lesson',null,null);
    raise exception 'A removed field accepted an edit';
  exception when no_data_found then null;
  end;
  update meetings set stage='archived' where id=meeting;
  begin
    perform save_collaborative_agenda_field(meeting,'opening_prayer',person,null,null,null);
    raise exception 'An archived field accepted an edit';
  exception when no_data_found then null;
  end;
end;
$test$;
rollback;
