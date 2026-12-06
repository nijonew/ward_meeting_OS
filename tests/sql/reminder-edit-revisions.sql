\set ON_ERROR_STOP on
begin;
create table public.reminders (id integer primary key, title text, status text default 'active');
insert into public.reminders (id, title) values (1, 'Existing reminder');
\ir ../../147_reminder_edit_revisions.sql

do $test$
declare
  original_revision uuid;
  updated_revision uuid;
begin
  select revision into original_revision from public.reminders where id = 1;
  if original_revision is null then
    raise exception 'An existing reminder has no revision';
  end if;
  update public.reminders set status = 'archived' where id = 1 returning revision into updated_revision;
  if updated_revision is not distinct from original_revision then
    raise exception 'Updating a reminder did not change its revision';
  end if;
  update public.reminders set title = 'Old draft' where id = 1 and revision = original_revision;
  if found then
    raise exception 'A stale revision changed the reminder';
  end if;
  update public.reminders set title = 'New draft' where id = 1 and revision = updated_revision;
  if not found then
    raise exception 'The current revision did not save';
  end if;
end;
$test$;
rollback;
