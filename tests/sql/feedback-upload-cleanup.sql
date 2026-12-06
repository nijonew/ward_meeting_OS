\set ON_ERROR_STOP on
begin;
create role authenticated;
create schema auth;
create schema storage;
create function auth.uid() returns uuid language sql as $$
  select nullif(current_setting('test.user', true), '')::uuid
$$;
create table storage.objects(bucket_id text, owner_id text);
alter table storage.objects enable row level security;
create policy "read fixture objects" on storage.objects for select to authenticated using (true);
grant usage on schema auth, storage to authenticated;
grant select, delete on storage.objects to authenticated;
\ir ../../138_feedback_upload_cleanup.sql

insert into storage.objects values
  ('feedback-images', 'ec813c5d-1185-4320-95d7-e8d8c071eacd'),
  ('feedback-images', '6766014c-345e-4e82-a75e-43b804937bb6'),
  ('announcement-images', 'ec813c5d-1185-4320-95d7-e8d8c071eacd');
set role authenticated;
select set_config('test.user','ec813c5d-1185-4320-95d7-e8d8c071eacd',true);
do $test$
declare
  removed integer;
begin
  delete from storage.objects;
  get diagnostics removed = row_count;
  if removed <> 1 or exists (
    select 1 from storage.objects where bucket_id = 'feedback-images' and owner_id = auth.uid()::text
  ) then raise exception 'Cleanup must remove only the caller’s own feedback upload'; end if;
end;
$test$;
rollback;
