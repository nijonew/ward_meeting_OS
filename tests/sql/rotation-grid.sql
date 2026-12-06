\set ON_ERROR_STOP on
begin;

create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.user', true), '')::uuid $$;
create table people(id uuid primary key default gen_random_uuid(), profile_id uuid);
create table callings(id uuid primary key default gen_random_uuid(), name text not null, current_holder_id uuid references people, active bool not null default true);
create table calling_features(calling_id uuid references callings, feature_key text);
create table meeting_types(id uuid primary key default gen_random_uuid(), slug text not null);
create table meetings(id uuid primary key default gen_random_uuid(), meeting_type_id uuid references meeting_types, date date default current_date+3, stage text default 'planning', cancelled bool default false);
create table rotations(id uuid primary key default gen_random_uuid(), meeting_type_id uuid references meeting_types, element_key text, next_index integer default 0);
create table rotation_members(id uuid primary key default gen_random_uuid(), rotation_id uuid references rotations, calling_id uuid references callings, sort_order integer);
create table bishopric_assignments(meeting_id uuid references meetings, role text, assigned_to_id uuid references people);
create table sacrament_assignments(meeting_id uuid references meetings, role text, assigned_to_id uuid references people);
create table meeting_element_notes(meeting_id uuid references meetings, element_key text, person_id uuid references people, note text, primary key (meeting_id, element_key));
grant usage on schema public,auth to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;

\ir ../../128_atomic_rotation_grid.sql

set role authenticated;
do $test$
declare
  actor uuid := gen_random_uuid();
  alice uuid;
  bob uuid;
  holder_calling uuid;
  other_calling uuid;
  type_id uuid;
  active_meeting uuid := '10000000-0000-0000-0000-000000000001';
  cancelled_meeting uuid := '20000000-0000-0000-0000-000000000002';
  thought_rotation uuid;
  prayer_rotation uuid;
  member_one uuid;
  member_two uuid;
  edits jsonb;
  replaced integer;
begin
  insert into people(profile_id) values(actor) returning id into alice;
  insert into people default values returning id into bob;
  insert into callings(name,current_holder_id) values('Secretary',alice) returning id into holder_calling;
  insert into callings(name,current_holder_id) values('Other calling',bob) returning id into other_calling;
  insert into calling_features values(holder_calling,'rotations');
  insert into meeting_types(slug) values('ward-council') returning id into type_id;
  insert into meetings(id,meeting_type_id,cancelled) values(active_meeting,type_id,false),(cancelled_meeting,type_id,true);
  insert into rotations(meeting_type_id,element_key) values(type_id,'spiritual_thought') returning id into thought_rotation;
  insert into rotations(meeting_type_id,element_key) values(type_id,'opening_prayer') returning id into prayer_rotation;
  insert into rotation_members(rotation_id,calling_id,sort_order) values(thought_rotation,holder_calling,0) returning id into member_one;
  insert into rotation_members(rotation_id,calling_id,sort_order) values(thought_rotation,other_calling,10) returning id into member_two;
  insert into rotation_members(rotation_id,calling_id,sort_order) values(prayer_rotation,holder_calling,0);
  insert into meeting_element_notes values(active_meeting,'spiritual_thought',alice,'Keep this topic');
  insert into bishopric_assignments values(active_meeting,'opening_prayer',bob);

  edits := jsonb_build_array(
    jsonb_build_object('meeting_id',active_meeting,'role','spiritual_thought','calling_id',other_calling,'expected_person_id',alice)
  );
  begin
    perform save_rotation_grid('ward-council',edits);
    raise exception 'Unauthorized edit succeeded';
  exception when insufficient_privilege then null;
  end;
  perform set_config('test.user', actor::text, true);
  begin
    perform save_rotation_grid('ward-council',edits || jsonb_build_array(
      jsonb_build_object('meeting_id',cancelled_meeting,'role','spiritual_thought','calling_id',other_calling,'expected_person_id',null)
    ));
    raise exception 'Cancelled meeting accepted';
  exception when invalid_parameter_value then null;
  end;
  if (select person_id from meeting_element_notes where meeting_id=active_meeting) <> alice then
    raise exception 'Batch persisted after a cancelled meeting rejection';
  end if;
  begin
    perform save_rotation_grid('ward-council',edits || jsonb_build_array(
      jsonb_build_object('meeting_id',active_meeting,'role','opening_prayer','calling_id',holder_calling,'expected_person_id',null)
    ));
    raise exception 'Stale edit accepted';
  exception when serialization_failure then null;
  end;
  perform save_rotation_grid('ward-council',edits);
  perform save_rotation_grid('ward-council',edits);
  if (select person_id from meeting_element_notes where meeting_id=active_meeting) <> bob or
     (select note from meeting_element_notes where meeting_id=active_meeting) <> 'Keep this topic' or
     (select assigned_to_id from bishopric_assignments where meeting_id=active_meeting) <> bob then
    raise exception 'Retry changed the meeting note or an untouched role';
  end if;

  perform reorder_rotation_members(thought_rotation,array[member_two,member_one]);
  if (select sort_order from rotation_members where id=member_two) <> 0 then raise exception 'Reorder did not persist'; end if;
  begin
    perform reorder_rotation_members(thought_rotation,array[member_one,member_one]);
    raise exception 'Duplicate IDs accepted';
  exception when serialization_failure then null;
  end;

  edits := jsonb_build_array(jsonb_build_object('meeting_id',active_meeting,'role','opening_prayer','person_id',alice));
  begin
    perform apply_rotation_batch('ward-council', edits || jsonb_build_array(
      jsonb_build_object('meeting_id',cancelled_meeting,'role','opening_prayer','person_id',alice)
    ), prayer_rotation, 1);
    raise exception 'Cancelled meeting accepted in bulk fill';
  exception when invalid_parameter_value then null;
  end;
  if (select assigned_to_id from bishopric_assignments where meeting_id=active_meeting) <> bob or
     (select next_index from rotations where id=prayer_rotation) <> 0 then
    raise exception 'Failed fill changed the meeting or pointer';
  end if;
  replaced := apply_rotation_batch('ward-council', edits, prayer_rotation, 1);
  if replaced <> 1 or
     (select assigned_to_id from bishopric_assignments where meeting_id=active_meeting) <> alice or
     (select next_index from rotations where id=prayer_rotation) <> 1 then
    raise exception 'Successful fill did not replace the assignment and advance the pointer';
  end if;
end;
$test$;

rollback;
