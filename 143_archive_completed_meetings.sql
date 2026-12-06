alter function public.meetings_with_real_activity(uuid[]) set search_path = public, pg_temp;

create function public.archive_completed_meetings()
returns integer language plpgsql security invoker set search_path = ''
as $$
declare
  archived_count integer;
begin
  with candidates as (
    select id from public.meetings
    where stage <> 'archived' and date < (now() at time zone 'America/Denver')::date
  ), active as (
    select meeting_id from public.meetings_with_real_activity(array(select id from candidates))
  )
  update public.meetings as meeting set stage = 'archived'
  where meeting.id in (select id from candidates)
    and meeting.stage <> 'archived' and meeting.date < (now() at time zone 'America/Denver')::date
    and (meeting.cancelled or meeting.id in (select meeting_id from active));
  get diagnostics archived_count = row_count;
  return archived_count;
end;
$$;

revoke all on function public.archive_completed_meetings() from public, anon, authenticated;
grant execute on function public.archive_completed_meetings() to service_role;
