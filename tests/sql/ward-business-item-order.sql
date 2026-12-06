\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create table meeting_types(id uuid primary key default gen_random_uuid(), slug text);
create table meetings(id uuid primary key default gen_random_uuid(), meeting_type_id uuid references meeting_types, stage text, cancelled boolean default false);
create table sacrament_rabnm(id uuid primary key default gen_random_uuid(), meeting_id uuid, type text, sort_order integer);
create function require_people_admin_feature(key text) returns void language plpgsql as $$
begin
  if not key = any(string_to_array(coalesce(current_setting('fixture.grants',true), ''), ',')) then raise insufficient_privilege; end if;
end;
$$;
grant usage on schema public to authenticated;
grant select, insert, update on all tables in schema public to authenticated;
\ir ../../141_ward_business_item_order.sql

set role authenticated;
do $test$
declare
  meeting_type uuid;
  meeting uuid;
  first uuid;
  second uuid;
  release uuid;
begin
  insert into meeting_types(slug) values('sacrament-meeting') returning id into meeting_type;
  insert into meetings(meeting_type_id,stage) values(meeting_type,'planning') returning id into meeting;
  insert into sacrament_rabnm(meeting_id,type,sort_order) values(meeting,'recognition',10) returning id into first;
  insert into sacrament_rabnm(meeting_id,type,sort_order) values(meeting,'recognition',20) returning id into second;
  insert into sacrament_rabnm(meeting_id,type,sort_order) values(meeting,'release',50) returning id into release;

  begin
    perform save_ward_business_item_order(meeting,'recognition',array[first,second],array[second,first]);
    raise exception 'Missing permission accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('fixture.grants','sacrament_planning,sacrament_rabnm',true);
  begin
    perform save_ward_business_item_order(meeting,'recognition',array[first,second],array[release,first]);
    raise exception 'An item from another section was accepted';
  exception when serialization_failure then null;
  end;
  perform save_ward_business_item_order(meeting,'recognition',array[first,second],array[second,first]);
  perform save_ward_business_item_order(meeting,'recognition',array[first,second],array[second,first]);
  begin
    perform save_ward_business_item_order(meeting,'recognition',array[first,second],array[first,second]);
    raise exception 'Stale order accepted';
  exception when serialization_failure then null;
  end;
  if (select array_agg(id order by sort_order) from sacrament_rabnm where type='recognition') is distinct from array[second,first]
    or (select sort_order from sacrament_rabnm where id=release) <> 50 then raise exception 'Reorder affected the wrong items'; end if;
end;
$test$;
rollback;
