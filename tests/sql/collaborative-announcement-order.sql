\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create table meeting_types(id uuid primary key default gen_random_uuid(), slug text);
create table meetings(id uuid primary key default gen_random_uuid(), meeting_type_id uuid references meeting_types, date date, stage text);
create table announcements(id uuid primary key default gen_random_uuid(), status text, where_announced text);
create table collaborative_announcement_order(
  meeting_id uuid references meetings, announcement_id uuid references announcements, sort_order integer,
  primary key (meeting_id, announcement_id)
);
create function require_people_admin_feature(key text) returns void language plpgsql as $$
begin
  if current_setting('fixture.grant',true) is distinct from key then raise insufficient_privilege; end if;
end;
$$;
grant usage on schema public to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;
\ir ../../135_collaborative_announcement_order.sql

set role authenticated;
do $test$
declare
  council uuid;
  target uuid;
  archived uuid;
  early uuid;
  late uuid;
  other uuid;
begin
  insert into meeting_types(slug) values ('ward-council') returning id into council;
  insert into meetings(meeting_type_id,stage) values(council,'planning') returning id into target;
  insert into meetings(meeting_type_id,stage) values(council,'archived') returning id into archived;
  insert into announcements(status,where_announced) values('published','Sacrament Meeting, Ward Council Meeting') returning id into early;
  insert into announcements(status,where_announced) values('published','Ward Council Meeting') returning id into late;
  insert into announcements(status,where_announced) values('published','Youth Council Meeting') returning id into other;

  begin
    perform save_collaborative_announcement_order(target,'{}',array[early,late]);
    raise exception 'Missing grant accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('fixture.grant','ward_council_planning',true);
  begin
    perform save_collaborative_announcement_order(archived,'{}',array[early,late]);
    raise exception 'Archived meeting accepted a reorder';
  exception when no_data_found then null;
  end;
  begin
    perform save_collaborative_announcement_order(target,'{}',array[early,other]);
    raise exception 'Another meeting’s announcement was accepted';
  exception when serialization_failure then null;
  end;
  perform save_collaborative_announcement_order(target,'{}',array[late,early]);
  begin
    perform save_collaborative_announcement_order(target,'{}',array[early,late]);
    raise exception 'Stale order was accepted';
  exception when serialization_failure then null;
  end;
  if (select array_agg(announcement_id order by sort_order) from collaborative_announcement_order where meeting_id=target)
    is distinct from array[late,early] then raise exception 'Saved order did not survive a stale write'; end if;
end;
$test$;
rollback;
