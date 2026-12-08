-- Persist the old image in the same transaction that archives the announcement.
create table public.announcement_image_cleanup (
  image_url text primary key,
  queued_at timestamptz not null default now()
);

alter table public.announcement_image_cleanup enable row level security;
revoke all on public.announcement_image_cleanup from public, anon, authenticated, service_role;
grant select, insert, delete on public.announcement_image_cleanup to service_role;

create function public.queue_archived_announcement_image()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.announcement_image_cleanup (image_url)
  values (old.image_url)
  on conflict do nothing;
  return null;
end;
$$;

revoke all on function public.queue_archived_announcement_image() from public, anon, authenticated;

create trigger queue_archived_announcement_image
after update of status, image_url on public.announcements
for each row
when (
  current_user = 'service_role'
  and old.status = 'published'
  and new.status = 'archived'
  and old.image_url is not null
  and new.image_url is null
)
execute function public.queue_archived_announcement_image();
