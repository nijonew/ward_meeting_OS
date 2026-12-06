\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create table meeting_types(id uuid primary key default gen_random_uuid(), slug text);
create table meetings(id uuid primary key default gen_random_uuid(), meeting_type_id uuid references meeting_types, date date, stage text);
create table agenda_items(id uuid primary key default gen_random_uuid(), meeting_id uuid references meetings,
  title text, body text, submitted_by_name text, submitted_by_email text, time_needed integer, status text,
  sort_order integer, created_at timestamptz default now(), notes text);
create function require_people_admin_feature(key text) returns void language plpgsql as $$
begin
  if current_setting('fixture.grant',true) is distinct from key then raise insufficient_privilege; end if;
end;
$$;
grant usage on schema public to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;
\ir ../../134_collaborative_agenda_edits.sql

set role authenticated;
do $test$
declare
  youth uuid;
  council uuid;
  prior uuid;
  target uuid;
  other uuid;
  future uuid;
  source_id uuid;
  item_id uuid;
  future_item uuid;
  other_item uuid;
  copy_id uuid;
begin
  insert into meeting_types(slug) values ('ward-council') returning id into council;
  insert into meeting_types(slug) values ('youth-council') returning id into youth;
  insert into meetings(meeting_type_id,date,stage) values(council,current_date-7,'archived') returning id into prior;
  insert into meetings(meeting_type_id,date,stage) values(council,current_date,'planning') returning id into target;
  insert into meetings(meeting_type_id,date,stage) values(youth,current_date-7,'archived') returning id into other;
  insert into meetings(meeting_type_id,date,stage) values(council,current_date+7,'planning') returning id into future;
  insert into agenda_items(meeting_id,title,notes,sort_order) values(prior,'Past title','Private discussion',10) returning id into source_id;
  insert into agenda_items(meeting_id,title,sort_order) values(target,'Existing title',10) returning id into item_id;
  insert into agenda_items(meeting_id,title) values(future,'Future title') returning id into future_item;
  insert into agenda_items(meeting_id,title) values(other,'Other meeting') returning id into other_item;
  begin
    perform edit_collaborative_agenda(target,'carry',source_id);
    raise exception 'Missing grant accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('fixture.grant','ward_council_agenda_items',true);
  begin
    perform edit_collaborative_agenda(target,'carry',future_item);
    raise exception 'Future agenda item accepted';
  exception when no_data_found then null;
  end;
  begin
    perform edit_collaborative_agenda(target,'carry',other_item);
    raise exception 'Agenda crossed meeting types';
  exception when no_data_found then null;
  end;
  perform edit_collaborative_agenda(target,'carry',source_id);
  perform edit_collaborative_agenda(target,'carry',source_id);
  select id into copy_id from agenda_items where meeting_id=target and carried_from_id=source_id;
  if copy_id is null or (select count(*) from agenda_items where meeting_id=target) <> 2
    or not exists(select 1 from agenda_items where id=source_id and notes='Private discussion' and meeting_id=prior)
    or exists(select 1 from agenda_items where id=copy_id and notes is not null)
  then raise exception 'Carry-forward changed history or copied private notes'; end if;
  begin
    perform edit_collaborative_agenda(target,'reorder',p_expected=>array[item_id],p_order=>array[copy_id,item_id]);
    raise exception 'Stale reorder accepted';
  exception when serialization_failure then null;
  end;
  perform edit_collaborative_agenda(target,'reorder',p_expected=>array[item_id,copy_id],p_order=>array[copy_id,item_id]);
  if (select sort_order from agenda_items where id=copy_id) <> 10 then raise exception 'Reorder did not persist'; end if;
end;
$test$;

rollback;
