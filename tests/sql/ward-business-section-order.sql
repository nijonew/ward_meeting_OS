\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create table ward_settings(id uuid primary key default gen_random_uuid(), ward_business_section_order text[], updated_at timestamptz);
insert into ward_settings(ward_business_section_order) values(array['new_calling','rabnm','release']);
create function require_people_admin_feature(key text) returns void language plpgsql as $$
begin
  if not key = any(string_to_array(coalesce(current_setting('fixture.grants',true), ''), ',')) then raise insufficient_privilege; end if;
end;
$$;
grant usage on schema public to authenticated;
grant select, update on ward_settings to authenticated;
\ir ../../140_ward_business_section_order.sql

set role authenticated;
do $test$
declare
  previous text[] := array['new_calling','rabnm','release'];
  requested text[] := array['release','new_calling','recognition','advancement','baptism','new_member','baby_blessing'];
begin
  perform set_config('fixture.grants','sacrament_planning',true);
  begin
    perform save_ward_business_section_order(previous,requested);
    raise exception 'Missing Ward Business permission accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('fixture.grants','sacrament_planning,sacrament_rabnm',true);
  begin
    perform save_ward_business_section_order(previous,array_fill('release'::text,array[7]));
    raise exception 'Duplicate sections accepted';
  exception when invalid_parameter_value then null;
  end;
  perform save_ward_business_section_order(previous,requested);
  perform save_ward_business_section_order(previous,requested);
  begin
    perform save_ward_business_section_order(previous,array['new_calling','recognition','release','advancement','baptism','new_member','baby_blessing']);
    raise exception 'Stale order accepted';
  exception when serialization_failure then null;
  end;
  if (select ward_business_section_order from ward_settings) is distinct from requested then
    raise exception 'The saved order was lost';
  end if;
end;
$test$;
rollback;
