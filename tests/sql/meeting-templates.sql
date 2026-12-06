\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
create table people(id uuid primary key default gen_random_uuid(), profile_id uuid, archived_at timestamptz, active boolean not null default true);
create table callings(id uuid primary key default gen_random_uuid(), name text, current_holder_id uuid references people, active bool default true);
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
create table sacrament_planning(meeting_id uuid primary key references meetings, special_format text, updated_at timestamptz, hidden_notes text);
create table sacrament_program_items(meeting_id uuid references meetings, item_key text check (item_key <> 'invalid'), sort_order integer);
create table sacrament_visiting_authorities(id uuid primary key default gen_random_uuid(), meeting_id uuid references meetings,
  person_id uuid references people, guest_name text, sort_order integer);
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
\ir ../../132_atomic_sacrament_format_and_visitors.sql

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
do $planning$
declare
  actor uuid := gen_random_uuid();
  admin_id uuid;
  visitor_person uuid;
  active_calling uuid;
  sac_type uuid;
  another_type uuid;
  target uuid;
  wrong_type uuid;
  archived uuid;
  visitor_id uuid;
  block_id uuid;
  existing_block uuid;
  old_hymn uuid;
begin
  insert into people(profile_id) values(actor) returning id into admin_id;
  insert into callings(current_holder_id) values(admin_id) returning id into active_calling;
  insert into calling_features values(active_calling,'sacrament_planning');
  insert into people default values returning id into visitor_person;
  insert into callings(name,current_holder_id) values('Stake High Councilor (North)',visitor_person);
  select id into sac_type from meeting_types where slug='sacrament-meeting';
  insert into meeting_types(slug) values('ward-council') returning id into another_type;
  insert into meetings(meeting_type_id) values(sac_type) returning id into target;
  insert into meetings(meeting_type_id) values(another_type) returning id into wrong_type;
  insert into meetings(meeting_type_id,stage) values(sac_type,'archived') returning id into archived;
  select id into block_id from meeting_elements where key='announcements';
  insert into meeting_elements(key) values('old_hymn') returning id into old_hymn;
  insert into meeting_planned_elements(meeting_id,element_id,sort_order) values(target,block_id,35) returning id into existing_block;
  insert into meeting_planned_elements(meeting_id,element_id,sort_order) values(target,old_hymn,99);
  insert into sacrament_planning(meeting_id,special_format,hidden_notes) values(target,'standard','existing private notes');
  insert into sacrament_program_items values(target,'speaker_1',55);
  insert into sacrament_program_templates values('primary_program','primary_program',20),('easter_meeting','invalid',10);
  insert into meeting_templates(meeting_type_id,format_key,element_id,sort_order,instance) values
    (sac_type,'primary_program',block_id,10,1),(sac_type,'primary_program',block_id,20,2),
    (sac_type,'easter_meeting',old_hymn,10,1);
  perform set_config('test.user','',true);
  begin
    perform apply_sacrament_meeting_format(target,'primary_program');
    raise exception 'Unauthorized format edit succeeded';
  exception when insufficient_privilege then null;
  end;
  perform set_config('test.user',actor::text,true);
  begin
    perform apply_sacrament_meeting_format(wrong_type,'primary_program');
    raise exception 'Format accepted on a council meeting';
  exception when insufficient_privilege then null;
  end;
  perform apply_sacrament_meeting_format(target,'primary_program');
  perform apply_sacrament_meeting_format(target,'primary_program');
  if (select count(*) from meeting_planned_elements where meeting_id=target and element_id=block_id) <> 2 or
     not exists (select 1 from meeting_planned_elements where id=existing_block and sort_order=35) or
     not exists (select 1 from meeting_planned_elements where meeting_id=target and element_id=old_hymn and sort_order=99) or
     not exists (select 1 from sacrament_planning where meeting_id=target and special_format='primary_program' and hidden_notes='existing private notes') or
     (select count(*) from sacrament_program_items where meeting_id=target and item_key='primary_program') <> 1 or     not exists (select 1 from sacrament_program_items where meeting_id=target and item_key='speaker_1' and sort_order=55)
  then raise exception 'Applying the format changed existing assignments or missed a template item'; end if;
  begin
    perform apply_sacrament_meeting_format(target,'easter_meeting');
    raise exception 'Invalid program item was accepted';
  exception when check_violation then null;
  end;
  if (select special_format from sacrament_planning where meeting_id=target) <> 'primary_program' then
    raise exception 'A failed apply changed the format';
  end if;

  perform change_sacrament_visitor(target,'add',p_person_id=>visitor_person);
  select id into visitor_id from sacrament_visiting_authorities where meeting_id=target and person_id=visitor_person;
  perform change_sacrament_visitor(target,'add',p_guest_name=>'  Visiting guest  ');
  begin
    perform change_sacrament_visitor(target,'add',p_person_id=>admin_id);
    raise exception 'An ineligible visitor was accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform change_sacrament_visitor(archived,'add',p_guest_name=>'Guest');
    raise exception 'Archived meeting accepted a visitor';
  exception when insufficient_privilege then null;
  end;
  begin
    perform change_sacrament_visitor(target,'remove',visitor_id,p_expected_guest_name=>'wrong snapshot');
    raise exception 'A stale visitor delete succeeded';
  exception when serialization_failure then null;
  end;
  perform change_sacrament_visitor(target,'edit',visitor_id,p_guest_name=>'Replacement guest',p_expected_person_id=>visitor_person);
  if (select count(*) from sacrament_visiting_authorities where meeting_id=target) <> 2 or
     not exists (select 1 from sacrament_visiting_authorities where id=visitor_id and guest_name='Replacement guest' and person_id is null) or
     not exists (select 1 from sacrament_visiting_authorities where meeting_id=target and guest_name='Visiting guest')
  then raise exception 'A visitor edit changed the rest of the list'; end if;
  perform change_sacrament_visitor(target,'remove',visitor_id,p_expected_guest_name=>'Replacement guest');
  if (select count(*) from sacrament_visiting_authorities where meeting_id=target) <> 1 then
    raise exception 'Visitor removal deleted other entries';
  end if;
end;
$planning$;
rollback;
