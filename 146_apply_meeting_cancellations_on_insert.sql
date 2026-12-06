create or replace function public.apply_meeting_cancellation_on_insert()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  window_reason text;
begin
  if new.cancelled then
    return new;
  end if;

  select cancellation.reason into window_reason
  from public.meeting_cancellations as cancellation
  join public.meeting_types as meeting_type on meeting_type.id = new.meeting_type_id
  where meeting_type.slug = any(cancellation.meeting_type_slugs)
    and new.date between cancellation.start_date and cancellation.end_date
  order by cancellation.start_date desc, cancellation.id
  limit 1;

  if found then
    new.cancelled := true;
    new.cancellation_note := window_reason;
  end if;
  return new;
end;
$$;

drop trigger if exists apply_meeting_cancellation_on_insert on public.meetings;
create trigger apply_meeting_cancellation_on_insert
before insert on public.meetings
for each row execute function public.apply_meeting_cancellation_on_insert();
