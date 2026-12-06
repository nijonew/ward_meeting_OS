\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
create table people(id uuid primary key default gen_random_uuid(), profile_id uuid, archived_at timestamptz);
create table callings(id uuid primary key default gen_random_uuid(), current_holder_id uuid references people, active bool default true);
create table calling_features(calling_id uuid references callings, feature_key text);
create table meeting_types(id uuid primary key default gen_random_uuid(), slug text);
create table meetings(id uuid primary key default gen_random_uuid(), meeting_type_id uuid references meeting_types, stage text default 'planning');
create table meeting_elements(id uuid primary key default gen_random_uuid(), key text, repeatable bool default false, max_slots integer);
create table meeting_element_types(meeting_type_id uuid references meeting_types, element_id uuid references meeting_elements);
create table meeting_planned_elements(id uuid primary key default gen_random_uuid(), meeting_id uuid references meetings,
  element_id uuid references meeting_elements, sort_order integer, slot_count integer);
create table meeting_templates(id uuid primary key default gen_random_uuid(), meeting_type_id uuid references meeting_types, format_key text,
  element_id uuid references meeting_elements, sort_order integer, slot_count integer);
create unique index meeting_templates_type_format_element_key on meeting_templates(meeting_type_id, coalesce(format_key, ''), element_id);
create table sacrament_planning(meeting_id uuid references meetings, special_format text);
create table sacrament_program_items(meeting_id uuid references meetings, item_key text, sort_order integer);
create table sacrament_program_templates(format_key text, item_key text, sort_order integer, unique(format_key,item_key));
grant usage on schema public,auth to authenticated;
grant select,update,insert,delete on all tables in schema public to authenticated;
-- Copy the feature check used by migration 129 without needing the people-merge fixture.
create function public.require_people_admin_feature(p_feature text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (
    select 1 from public.people as person join public.callings as calling on calling.current_holder_id = person.id
    join public.calling_features as grant_row on grant_row.calling_id = calling.id
    where person.profile_id = auth.uid() and person.archived_at is null and calling.active and grant_row.feature_key = p_feature
  ) then raise insufficient_privilege; end if;
end;
$$;

\ir ../../131_atomic_meeting_templates.sql

set role authenticated;
do $test$
declare
  actor uuid := gen_random_uuid();
  person_id uuid;
  grant_id uuid;
  target_type uuid;
  target_meeting uuid;
  other_meeting uuid;
  archived_meeting uuid;
  announcements_id uuid;
  speaking_id uuid;
  archived_row_id uuid;
  included_order uuid[];
  announcement_rows integer;
  default_row_id uuid;
  standard_order uuid[];
begin
  insert into people(profile_id) values(actor) returning id into person_id;
  insert into callings(current_holder_id) values(person_id) returning id into grant_id;
  insert into calling_features values(grant_id,'sacrament_planning');
  insert into meeting_types(slug) values('sacrament-meeting') returning id into target_type;
  insert into meetings(meeting_type_id) values(target_type) returning id into target_meeting;
  insert into meetings(meeting_type_id) values(target_type) returning id into other_meeting;
  insert into meetings(meeting_type_id,stage) values(target_type,'archived') returning id into archived_meeting;
  insert into meeting_elements(key) values('announcements') returning id into announcements_id;
  insert into meeting_elements(key,repeatable,max_slots) values('speaking',true,4) returning id into speaking_id;
  insert into meeting_element_types values(target_type,announcements_id),(target_type,speaking_id);
  insert into meeting_templates(meeting_type_id,format_key,element_id,sort_order) values
    (target_type,'standard',speaking_id,10),(target_type,'primary_program',speaking_id,10);
  insert into meeting_planned_elements(meeting_id,element_id,sort_order) values(archived_meeting,announcements_id,10)
    returning id into archived_row_id;
  insert into sacrament_program_templates values('standard','old_program_item',10),('primary_program','keep_other_format',10);
  insert into sacrament_program_items values(target_meeting,'opening_hymn',10),(target_meeting,'opening_hymn',20);
  begin
    perform edit_meeting_template('add', p_meeting_id => target_meeting, p_element_id => speaking_id);
    raise exception 'Unauthorized agenda edit succeeded';
  exception when insufficient_privilege then null;
  end;
  perform set_config('test.user',actor::text,true);
  begin
    perform edit_meeting_template('add', p_type_id => target_type, p_format => 'standard', p_element_id => speaking_id);
    raise exception 'Meeting planner gained default template admin access';
  exception when insufficient_privilege then null;
  end;
  begin
    perform edit_meeting_template('remove', p_meeting_id => target_meeting, p_row_id => archived_row_id);
    raise exception 'Other meeting’s row removed';
  exception when no_data_found then null;
  end;
  begin
    perform edit_meeting_template('add', p_meeting_id => archived_meeting, p_element_id => speaking_id);
    raise exception 'Archived meeting changed';
  exception when invalid_parameter_value then null;
  end;

  perform edit_meeting_template('add', p_meeting_id => target_meeting, p_element_id => announcements_id);
  perform edit_meeting_template('add', p_meeting_id => target_meeting, p_element_id => announcements_id);
  perform edit_meeting_template('add', p_meeting_id => target_meeting, p_element_id => speaking_id);
  perform edit_meeting_template('add', p_meeting_id => target_meeting, p_element_id => speaking_id);
  select array_agg(id order by sort_order) into included_order from meeting_planned_elements where meeting_id=target_meeting;
  if cardinality(included_order) <> 3 then raise exception 'Agenda cardinality changed'; end if;
  begin
    perform edit_meeting_template('slots', p_meeting_id => target_meeting, p_row_id => included_order[3], p_count => 5);
    raise exception 'Slot limit ignored';
  exception when invalid_parameter_value then null;
  end;
  perform edit_meeting_template('slots', p_meeting_id => target_meeting, p_row_id => included_order[3], p_count => 4);
  begin
    perform edit_meeting_template('reorder', p_meeting_id => target_meeting, p_expected => included_order[1:2], p_order => array[included_order[3],included_order[1],included_order[2]]);
    raise exception 'Stale order accepted';
  exception when serialization_failure then null;
  end;
  perform edit_meeting_template('reorder', p_meeting_id => target_meeting, p_expected => included_order,
    p_order => array[included_order[3],included_order[1],included_order[2]]);

  begin
    perform edit_meeting_template('publish', p_meeting_id => target_meeting);
    raise exception 'Bad program copy accepted';
  exception when unique_violation then null;
  end;
  if not exists (select 1 from meeting_templates where meeting_type_id=target_type and format_key='standard' and element_id=speaking_id)
    or not exists (select 1 from sacrament_program_templates where format_key='standard' and item_key='old_program_item')
    or exists (select 1 from meeting_templates where meeting_type_id=target_type and format_key='standard' and element_id=announcements_id)
  then raise exception 'Failed publish partially changed the default'; end if;

  delete from sacrament_program_items where meeting_id=target_meeting and sort_order=20;
  perform edit_meeting_template('publish', p_meeting_id => target_meeting);
  select count(*) into announcement_rows from meeting_templates
    where meeting_type_id=target_type and format_key='standard' and element_id=announcements_id;
  if announcement_rows <> 2 or
    not exists (select 1 from meeting_templates where meeting_type_id=target_type and format_key='primary_program') or
    not exists (select 1 from sacrament_program_templates where format_key='standard' and item_key='opening_hymn') or
    not exists (select 1 from sacrament_program_templates where format_key='primary_program' and item_key='keep_other_format') or
    exists (select 1 from meeting_planned_elements where meeting_id=other_meeting)
  then raise exception 'Published agenda or format isolation failed'; end if;

  insert into calling_features values(grant_id,'meeting_templates_admin');
  perform edit_meeting_template('add', p_type_id => target_type, p_format => 'primary_program', p_element_id => announcements_id);
  select id into default_row_id from meeting_templates
    where meeting_type_id=target_type and format_key='primary_program' and element_id=announcements_id;
  if default_row_id is null then raise exception 'Default agenda add failed'; end if;
  begin
    perform edit_meeting_template('remove', p_type_id => target_type, p_format => 'standard', p_row_id => default_row_id);
    raise exception 'Default agenda edit crossed formats';
  exception when no_data_found then null;
  end;
  perform edit_meeting_template('remove', p_type_id => target_type, p_format => 'primary_program', p_row_id => default_row_id);
  select array_agg(id order by sort_order, id) into standard_order from meeting_templates
    where meeting_type_id=target_type and format_key='standard';
  perform edit_meeting_template('reorder', p_type_id => target_type, p_format => 'standard', p_expected => standard_order,
    p_order => array[standard_order[2],standard_order[1],standard_order[3]]);
  if (select sort_order from meeting_templates where id=standard_order[2]) <> 10 then
    raise exception 'Default agenda reorder did not persist';
  end if;
end;
$test$;
rollback;
