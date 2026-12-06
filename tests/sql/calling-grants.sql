\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
create table people(id uuid primary key, profile_id uuid, archived_at timestamptz);
create table callings(id uuid primary key, current_holder_id uuid references people, active boolean not null default true);
create table features(key text primary key, label text not null, category text not null, sort_order integer not null);
create table calling_features(calling_id uuid references callings, feature_key text references features, unique(calling_id,feature_key));
alter table calling_features enable row level security;
create policy "authenticated read calling_features" on calling_features for select to authenticated using (true);
create policy "authenticated write calling_features" on calling_features for all to authenticated using (true) with check (true);
grant usage on schema public,auth to anon,authenticated;
grant select on people,callings,features to authenticated;
grant select,insert,update,delete on calling_features to authenticated;

\ir ../../130_calling_feature_permissions.sql

insert into people(id,profile_id) values
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002');
insert into callings(id,current_holder_id) values
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001'),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002');
insert into features values ('table_admin_callings','Callings','Table Admin',1),
 ('sacrament_template','Template','Sacrament Meeting',2),
 ('calling_planning','Calling planning','Tools',3), ('verify_logins','Verify logins','Tools',4),
 ('meeting_schedule','Meeting schedule','Tools',5);
insert into calling_features values
 ('30000000-0000-0000-0000-000000000001','table_admin_callings'),
 ('30000000-0000-0000-0000-000000000002','sacrament_template'),
 ('30000000-0000-0000-0000-000000000002','calling_planning');

set role authenticated;
do $test$
declare
  administrator uuid := '30000000-0000-0000-0000-000000000001';
  member uuid := '30000000-0000-0000-0000-000000000002';
  changes jsonb;
begin
  perform set_config('test.user','20000000-0000-0000-0000-000000000002',true);
  if public.can_administer_calling_features() then raise exception 'Ordinary member can edit grants'; end if;
  if not exists (select 1 from calling_features where calling_id=member and feature_key='calling_planning') then
    raise exception 'Existing feature reads stopped working';
  end if;
  changes := jsonb_build_array(jsonb_build_object('calling_id',member,'feature_key','verify_logins','enabled',true));
  begin
    perform public.save_calling_feature_changes(changes);
    raise exception 'Ordinary member wrote grants';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into calling_features values(member,'verify_logins');
    raise exception 'Ordinary member wrote directly to the grant table';
  exception when insufficient_privilege then null;
  end;

  perform set_config('test.user','20000000-0000-0000-0000-000000000001',true);
  if exists (select 1 from public.calling_feature_checklist_catalog() where key='sacrament_template') then
    raise exception 'Hidden feature appeared in the editor catalog';
  end if;
  insert into calling_features values(member,'meeting_schedule');
  begin
    perform public.save_calling_feature_changes(changes || jsonb_build_array(
      jsonb_build_object('calling_id',member,'feature_key','sacrament_template','enabled',false)));
    raise exception 'Checklist removed a hidden feature';
  exception when invalid_parameter_value then null;
  end;
  if exists (select 1 from calling_features where calling_id=member and feature_key='verify_logins') then
    raise exception 'Failed grant batch committed a partial change';
  end if;
  perform public.save_calling_feature_changes(changes);
  perform public.save_calling_feature_changes(changes);
  perform public.save_calling_feature_changes(jsonb_build_array(
    jsonb_build_object('calling_id',member,'feature_key','calling_planning','enabled',false),
    jsonb_build_object('calling_id',administrator,'feature_key','table_admin_callings','enabled',false)
  ));
  if public.can_administer_calling_features() or
    (select count(*) from calling_features where calling_id=member and feature_key in ('verify_logins','meeting_schedule','sacrament_template')) <> 3 or
    exists (select 1 from calling_features where calling_id=member and feature_key='calling_planning') then
    raise exception 'Save did not preserve unrelated grants or remove changed grants';
  end if;
end;
$test$;
rollback;
