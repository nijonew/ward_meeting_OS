\set ON_ERROR_STOP on
begin;

create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.user', true), '')::uuid $$;
create table profiles(id uuid primary key default gen_random_uuid());
create table people(id uuid primary key default gen_random_uuid(), name text not null, profile_id uuid unique references profiles,
  active bool default true, archived_at timestamptz, attendance_status text);
create table callings(id uuid primary key default gen_random_uuid(), current_holder_id uuid references people, active bool default true);
create table calling_features(calling_id uuid references callings, feature_key text);
create table calling_planning(id uuid primary key default gen_random_uuid(), candidate_person_ids uuid[]);
create table features(key text primary key, label text, category text, sort_order int);
create table fixture_people_references(id uuid primary key default gen_random_uuid(), person_id uuid references people);

grant usage on schema public,auth to authenticated, anon;
grant select,insert,update,delete on people,callings to authenticated;
grant select on calling_features,profiles to authenticated;

\ir ../../096_merge_people.sql
\ir ../../129_people_admin_writes.sql

insert into profiles(id) values ('10000000-0000-0000-0000-000000000001'), ('10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000003'), ('10000000-0000-0000-0000-000000000004');
insert into people(id,name,profile_id) values
  ('20000000-0000-0000-0000-000000000001','Admin','10000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000002','Keep',null),
  ('20000000-0000-0000-0000-000000000003','Duplicate',null);
insert into callings(id,current_holder_id) values
  ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000002',null),
  ('30000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000003');
insert into calling_features select '30000000-0000-0000-0000-000000000001', key
  from unnest(array['verify_logins','merge_people','table_admin_callings']) as keys(key);
insert into fixture_people_references(person_id) values ('20000000-0000-0000-0000-000000000003');
insert into calling_planning(candidate_person_ids) values (array[
  '20000000-0000-0000-0000-000000000002'::uuid, '20000000-0000-0000-0000-000000000003'::uuid]);
set role authenticated;

do $permissions$
begin
  if has_function_privilege('authenticated', 'public.merge_people_unchecked(uuid,uuid)', 'execute')
    or has_function_privilege('authenticated', 'public.list_people_references_unchecked(uuid)', 'execute')
    or has_function_privilege('anon', 'public.merge_people(uuid,uuid)', 'execute') then
    raise exception 'An internal or anonymous merge grant is still present';
  end if;
end;
$permissions$;

do $test$
declare
  keep uuid := '20000000-0000-0000-0000-000000000002';
  duplicate uuid := '20000000-0000-0000-0000-000000000003';
  login uuid := '10000000-0000-0000-0000-000000000002';
  other_login uuid := '10000000-0000-0000-0000-000000000003';
  new_login uuid := '10000000-0000-0000-0000-000000000004';
  calling_to_add uuid := '30000000-0000-0000-0000-000000000002';
  calling_with_holder uuid := '30000000-0000-0000-0000-000000000003';
  edits jsonb;
  linked uuid;
begin
  begin
    perform public.merge_people(keep,duplicate);
    raise exception 'Unapproved merge succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.list_people_references(duplicate);
    raise exception 'Unapproved reference read succeeded';
  exception when insufficient_privilege then null;
  end;
  perform set_config('test.user','10000000-0000-0000-0000-000000000001',true);
  if not exists (select 1 from public.list_people_references(duplicate)
    where table_name = 'fixture_people_references' and row_count = 1) then
    raise exception 'Approved reference lookup missed a record';
  end if;
  linked := public.verify_person_login(login,keep);
  if linked <> keep or public.verify_person_login(login,keep) <> keep then
    raise exception 'Verification failed or retry returned a different person';
  end if;
  begin
    perform public.verify_person_login(other_login,keep);
    raise exception 'Verification replaced an existing login';
  exception when invalid_parameter_value then null;
  end;
  linked := public.verify_person_login(new_login,null,'  New member  ');
  if (select name from people where id = linked) <> 'New member' then raise exception 'New member not created'; end if;

  edits := jsonb_build_array(jsonb_build_object('id',calling_to_add,'expected_holder_id',null,'assign',true));
  begin
    perform public.save_person_calling_changes(keep,edits || jsonb_build_array(
      jsonb_build_object('id',calling_with_holder,'expected_holder_id',null,'assign',true)
    ));
    raise exception 'Stale calling transfer succeeded';
  exception when serialization_failure then null;
  end;
  if (select current_holder_id from callings where id=calling_to_add) is not null then
    raise exception 'Rejected calling batch partially committed';
  end if;
  perform public.save_person_calling_changes(keep,edits);
  if (select current_holder_id from callings where id=calling_to_add) <> keep then raise exception 'Calling edit did not persist'; end if;
  perform public.merge_people(keep,duplicate);
  if exists (select 1 from people where id=duplicate) then raise exception 'Duplicate was not removed'; end if;
end;
$test$;

reset role;
do $test$
begin
  if (select person_id from fixture_people_references) <> '20000000-0000-0000-0000-000000000002' or
     (select cardinality(candidate_person_ids) from calling_planning) <> 1 then
    raise exception 'Person references were not moved or deduplicated';
  end if;
end;
$test$;

rollback;
