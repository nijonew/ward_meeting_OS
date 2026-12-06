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
create table sacrament_assignments(id uuid primary key default gen_random_uuid(), meeting_id uuid, role text,
  assigned_to_id uuid references people, guest_name text);
create function require_people_admin_feature(key text) returns void language plpgsql as $$
begin
  if current_setting('fixture.grant',true) is distinct from key then raise insufficient_privilege; end if;
end;
$$;
grant usage on schema public to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;


\ir ../../145_sacrament_agenda_role_patches.sql

set role authenticated;
do $test$
declare
  sacrament uuid;
  meeting uuid;
  original uuid;
  replacement uuid;
  opening uuid;
  closing uuid;
  first_edit jsonb;
  rejected_edit jsonb;
begin
  insert into meeting_types(slug) values('sacrament-meeting') returning id into sacrament;
  insert into meetings(meeting_type_id,stage) values(sacrament,'planning') returning id into meeting;
  insert into people default values returning id into original;
  insert into people default values returning id into replacement;
  insert into meeting_elements(key,resolution_kind) values('opening_prayer','person_role') returning id into opening;
  insert into meeting_elements(key,resolution_kind) values('closing_prayer','person_role') returning id into closing;
  insert into meeting_templates values(sacrament,'standard',opening),(sacrament,'standard',closing);
  insert into sacrament_assignments(meeting_id,role,assigned_to_id) values
    (meeting,'opening_prayer',original), (meeting,'closing_prayer',original);
  first_edit := jsonb_build_object('role','opening_prayer','assigned_to_id',replacement,'expected_person_id',original);
  rejected_edit := jsonb_build_object('role','closing_prayer','assigned_to_id',gen_random_uuid(),'expected_person_id',original);
  begin
    perform save_sacrament_agenda_roles(meeting,jsonb_build_array(first_edit));
    raise exception 'Missing planning grant accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('fixture.grant','sacrament_planning',true);
  begin
    perform save_sacrament_agenda_roles(meeting,jsonb_build_array(first_edit,rejected_edit));
    raise exception 'An unknown person was accepted';
  exception when foreign_key_violation then null;
  end;
  if (select count(*) from sacrament_assignments where meeting_id=meeting and assigned_to_id=original) <> 2 then
    raise exception 'The failed batch changed another role or lost an existing assignment';
  end if;
  perform save_sacrament_agenda_roles(meeting,jsonb_build_array(first_edit));
  perform save_sacrament_agenda_roles(meeting,jsonb_build_array(first_edit));
  begin
    perform save_sacrament_agenda_roles(meeting,jsonb_build_array(jsonb_build_object(
      'role','opening_prayer','assigned_to_id',null,'expected_person_id',original
    )));
    raise exception 'Stale assignment accepted';
  exception when serialization_failure then null;
  end;
  if (select assigned_to_id from sacrament_assignments where meeting_id=meeting and role='opening_prayer') is distinct from replacement
    or (select count(*) from sacrament_assignments where meeting_id=meeting) <> 2 then
    raise exception 'The retry duplicated the assignment or the stale write cleared it';
  end if;
end;
$test$;
rollback;
