-- Run in a disposable, empty PostgreSQL database.
\set ON_ERROR_STOP on
begin;

create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.people (id uuid primary key, profile_id uuid);
create table public.callings (id uuid primary key, current_holder_id uuid, active boolean);
create table public.calling_features (calling_id uuid, feature_key text);
create table public.meeting_types (id uuid primary key, slug text);
create table public.meetings (id uuid primary key, meeting_type_id uuid, stage text);
create table public.sacrament_program_items (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id),
  item_key text not null,
  sort_order integer not null,
  unique (meeting_id, item_key)
);
create table public.sacrament_speakers_adults (meeting_id uuid, slot text);
create table public.sacrament_speakers_youth (meeting_id uuid, slot text);
create table public.sacrament_music (meeting_id uuid, slot text);
grant usage on schema auth to authenticated;
grant select on all tables in schema public to authenticated;
grant insert, update, delete on public.sacrament_program_items to authenticated;
grant delete on public.sacrament_speakers_adults, public.sacrament_speakers_youth, public.sacrament_music to authenticated;
grant update (stage) on public.meetings to authenticated;

insert into public.people values ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000011');
insert into public.callings values ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000010', true);
insert into public.calling_features values ('00000000-0000-4000-8000-000000000012', 'sacrament_planning');
insert into public.meeting_types values ('00000000-0000-4000-8000-000000000020', 'sacrament-meeting');
insert into public.meetings values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000020', 'planning'),
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000020', 'archived');
insert into public.sacrament_program_items values
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001', 'speaker_1', 10),
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000001', 'intermediate_hymn_4', 20),
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000002', 'speaker_1', 10);
insert into public.sacrament_speakers_adults values
  ('00000000-0000-4000-8000-000000000001', 'speaker_1'),
  ('00000000-0000-4000-8000-000000000002', 'speaker_1');

\ir ../../122_atomic_teaching_program.sql

do $$
begin
  if has_function_privilege('anon', 'public.edit_sacrament_program(uuid,text,text,uuid,uuid[],uuid[])', 'execute') then
    raise exception 'anonymous caller can execute edit';
  end if;
end
$$;

create function public.fixture_block_speaker_delete() returns trigger language plpgsql as $$
begin
  if current_setting('wardos.fixture_fail_delete', true) = 'yes' then
    raise check_violation using message = 'Fixture rejected speaker cleanup.';
  end if;
  return old;
end
$$;
create trigger fixture_block_speaker_delete before delete on public.sacrament_speakers_adults
  for each row execute function public.fixture_block_speaker_delete();

set local role authenticated;
do $$
declare
  meeting uuid := '00000000-0000-4000-8000-000000000001';
  archive uuid := '00000000-0000-4000-8000-000000000002';
  speaker uuid := '00000000-0000-4000-8000-000000000101';
  hymn uuid := '00000000-0000-4000-8000-000000000102';
  other_item uuid := '00000000-0000-4000-8000-000000000201';
  added uuid;
begin
  begin
    perform public.edit_sacrament_program(meeting, 'append', 'testimony');
    raise exception 'an account without a grant could edit';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000011', true);
  perform public.edit_sacrament_program(meeting, 'append', 'intermediate_hymn');
  select id into strict added from public.sacrament_program_items where meeting_id = meeting and item_key = 'intermediate_hymn_5';

  perform public.edit_sacrament_program(meeting, 'reorder', p_expected_order => array[speaker,hymn,added], p_new_order => array[added,speaker,hymn]);
  if (select array_agg(id order by sort_order, id) from public.sacrament_program_items where meeting_id = meeting)
    is distinct from array[added,speaker,hymn] then
    raise exception 'saved order did not match';
  end if;

  begin
    perform public.edit_sacrament_program(meeting, 'reorder', p_expected_order => array[speaker,hymn,added], p_new_order => array[speaker,added,hymn]);
    raise exception 'stale reorder was accepted';
  exception when serialization_failure then null;
  end;
  begin
    perform public.edit_sacrament_program(meeting, 'reorder', p_expected_order => array[added,speaker,hymn], p_new_order => array[added,speaker,speaker]);
    raise exception 'invalid permutation was accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.edit_sacrament_program(meeting, 'remove', p_item_id => other_item);
    raise exception 'removed from another meeting';
  exception when no_data_found then null;
  end;
  begin
    perform public.edit_sacrament_program(archive, 'remove', p_item_id => other_item);
    raise exception 'archived meeting was editable';
  exception when insufficient_privilege then null;
  end;

  perform set_config('wardos.fixture_fail_delete', 'yes', true);
  begin
    perform public.edit_sacrament_program(meeting, 'remove', p_item_id => speaker);
    raise exception 'remove succeeded after cleanup failed';
  exception when check_violation then null;
  end;
  if not exists (select 1 from public.sacrament_program_items where id = speaker) then
    raise exception 'failed removal left a partially changed program';
  end if;
  perform set_config('wardos.fixture_fail_delete', 'no', true);

  perform public.edit_sacrament_program(meeting, 'remove', p_item_id => speaker);
  if exists (select 1 from public.sacrament_program_items where id = speaker)
    or exists (select 1 from public.sacrament_speakers_adults where meeting_id = meeting) then
    raise exception 'speaker removal did not clean up';
  end if;
  if not exists (select 1 from public.sacrament_speakers_adults where meeting_id = archive) then
    raise exception 'speaker removal affected another meeting';
  end if;
end
$$;

rollback;
