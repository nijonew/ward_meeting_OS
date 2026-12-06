\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.announcements(id int primary key, status text, image_url text);
grant select, update on public.announcements to service_role, authenticated;
grant delete on public.announcements to service_role;
\ir ../../149_announcement_image_cleanup.sql

insert into public.announcements values
  (1, 'published', 'expired.png'), (2, 'published', 'manual.png'),
  (3, 'published', 'replaced.png'), (4, 'published', 'rolled-back.png');

set local role authenticated;
update public.announcements set status = 'archived', image_url = null where id = 2;
do $$
begin
  select image_url from public.announcement_image_cleanup;
  raise exception 'Authenticated users can read the cleanup queue';
exception when insufficient_privilege then
  null;
end;
$$;

set local role service_role;
update public.announcements set image_url = 'new.png' where id = 3;
update public.announcements set status = 'archived', image_url = null where id = 1;
delete from public.announcements where id = 1;
savepoint archive;
update public.announcements set status = 'archived', image_url = null where id = 4;
rollback to savepoint archive;

do $$
begin
  if (select array_agg(image_url order by image_url) from public.announcement_image_cleanup)
      is distinct from array['expired.png'] then
    raise exception 'Only committed automatic archives should queue image cleanup';
  end if;
end;
$$;

delete from public.announcement_image_cleanup where image_url = 'expired.png';
rollback;
