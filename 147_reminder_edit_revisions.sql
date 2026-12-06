alter table public.reminders
  add column if not exists revision uuid not null default gen_random_uuid();

create or replace function public.set_reminder_edit_revision()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.revision := gen_random_uuid();
  return new;
end;
$$;

drop trigger if exists set_reminder_edit_revision on public.reminders;
create trigger set_reminder_edit_revision
before update on public.reminders
for each row execute function public.set_reminder_edit_revision();
