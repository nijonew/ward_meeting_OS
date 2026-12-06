create function public.sacrament_announcement_is_current(
  p_status text, p_recurrence text, p_start_date date, p_end_date date,
  p_start_time time, p_end_time time
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_status = 'published' and (
    (nullif(p_recurrence, '') is not null and p_end_date is null)
    or coalesce(p_end_date, p_start_date) is null
    or (coalesce(p_end_date, p_start_date), coalesce(p_end_time, p_start_time, time '24:00')) >=
      ((now() at time zone 'America/Denver')::date, (now() at time zone 'America/Denver')::time)
  );
$$;

create function public.sacrament_announcement_applies_to_meeting(
  p_channels text, p_meeting_date date, p_start_date date, p_end_date date, p_recurrence text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select exists (
    select 1 from unnest(string_to_array(p_channels, ',')) as channel(label)
    where btrim(channel.label) = 'Sacrament Meeting'
  ) and (p_start_date is null or (p_meeting_date >= p_start_date and (
    (nullif(p_recurrence, '') is not null and p_end_date is null)
    or p_meeting_date <= coalesce(p_end_date, p_start_date)
  )));
$$;

create index if not exists sacrament_announcement_pulls_block_sort_idx
  on public.sacrament_announcement_pulls(planned_element_id, sort_order);
create index if not exists sacrament_announcement_pulls_meeting_idx
  on public.sacrament_announcement_pulls(meeting_id);

create function public.sync_sacrament_announcements(p_meeting_id uuid, p_announcement_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  meeting_date date;
  block_id uuid;
begin
  select meeting.date into meeting_date from public.meetings as meeting
    join public.meeting_types as mt on mt.id = meeting.meeting_type_id
    where meeting.id = p_meeting_id and mt.slug = 'sacrament-meeting' and meeting.stage <> 'archived'
      and not meeting.cancelled and meeting.date >= (now() at time zone 'America/Denver')::date
    for update of meeting;
  if not found then return; end if;

  delete from public.sacrament_announcement_pulls as pull using public.announcements as announcement
    where pull.meeting_id = p_meeting_id and pull.announcement_id = announcement.id
      and (p_announcement_id is null or announcement.id = p_announcement_id)
      and not public.sacrament_announcement_is_current(
        announcement.status, announcement.recurrence, announcement.start_date, announcement.end_date,
        announcement.start_time, announcement.end_time
      );

  select planned.id into block_id from public.meeting_planned_elements as planned
    join public.meeting_elements as element on element.id = planned.element_id
    where planned.meeting_id = p_meeting_id and element.key = 'announcements'
    order by planned.sort_order, planned.id limit 1;
  if block_id is null then return; end if;

  insert into public.sacrament_announcement_pulls(announcement_id, meeting_id, planned_element_id, sort_order)
    select announcement.id, p_meeting_id, block_id,
      coalesce((select max(sort_order) from public.sacrament_announcement_pulls where planned_element_id = block_id), 0)
      + row_number() over (order by announcement.start_date nulls last, announcement.title, announcement.id) * 10
    from public.announcements as announcement
    where (p_announcement_id is null or announcement.id = p_announcement_id)
      and public.sacrament_announcement_is_current(
        announcement.status, announcement.recurrence, announcement.start_date, announcement.end_date,
        announcement.start_time, announcement.end_time
      )
      and public.sacrament_announcement_applies_to_meeting(
        announcement.where_announced, meeting_date, announcement.start_date, announcement.end_date, announcement.recurrence
      )
      and not exists (select 1 from public.sacrament_announcement_pulls as pull
        where pull.meeting_id = p_meeting_id and pull.announcement_id = announcement.id)
      and not exists (select 1 from public.sacrament_announcement_exclusions as exclusion
        where exclusion.meeting_id = p_meeting_id and exclusion.announcement_id = announcement.id)
    on conflict (announcement_id, meeting_id) do nothing;
end;
$$;

create function public.sync_sacrament_announcement_on_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meeting_id uuid;
begin
  for meeting_id in
    select meeting.id from public.meetings as meeting
    join public.meeting_types as mt on mt.id = meeting.meeting_type_id
    where mt.slug = 'sacrament-meeting' and meeting.stage <> 'archived' and not meeting.cancelled
      and meeting.date >= (now() at time zone 'America/Denver')::date
      and (
        exists (select 1 from public.sacrament_announcement_pulls as pull
          where pull.meeting_id = meeting.id and pull.announcement_id = new.id)
        or (public.sacrament_announcement_is_current(new.status, new.recurrence, new.start_date, new.end_date, new.start_time, new.end_time)
          and public.sacrament_announcement_applies_to_meeting(new.where_announced, meeting.date, new.start_date, new.end_date, new.recurrence))
      )
    order by meeting.id
  loop
    perform public.sync_sacrament_announcements(meeting_id, new.id);
  end loop;
  return null;
end;
$$;

create function public.sync_sacrament_announcement_blocks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meeting_id uuid;
begin
  for meeting_id in
    select distinct planned.meeting_id from inserted_blocks as planned
    join public.meeting_elements as element on element.id = planned.element_id
    where element.key = 'announcements' order by planned.meeting_id
  loop
    perform public.sync_sacrament_announcements(meeting_id);
  end loop;
  return null;
end;
$$;

create function public.sync_sacrament_announcement_meeting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_sacrament_announcements(new.id);
  return null;
end;
$$;

create trigger sync_sacrament_announcement_on_write
  after insert or update of status, where_announced, start_date, end_date, start_time, end_time, recurrence
  on public.announcements for each row execute function public.sync_sacrament_announcement_on_write();

create trigger sync_sacrament_announcement_blocks
  after insert on public.meeting_planned_elements
  referencing new table as inserted_blocks
  for each statement execute function public.sync_sacrament_announcement_blocks();

create trigger sync_sacrament_announcement_meeting
  after update of date, stage, cancelled on public.meetings
  for each row when (old.date is distinct from new.date or old.stage is distinct from new.stage or old.cancelled is distinct from new.cancelled)
  execute function public.sync_sacrament_announcement_meeting();

create function public.edit_sacrament_announcements(
  p_meeting_id uuid,
  p_action text,
  p_block_id uuid,
  p_announcement_id uuid default null,
  p_expected uuid[] default null,
  p_order uuid[] default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_order uuid[];
  current_block uuid;
begin
  perform public.lock_sacrament_planning_meeting(p_meeting_id);
  perform 1 from public.meeting_planned_elements as planned
    join public.meeting_elements as element on element.id = planned.element_id
    where planned.id = p_block_id and planned.meeting_id = p_meeting_id and element.key = 'announcements';
  if not found then raise no_data_found using message = 'This announcement block is no longer on the agenda.'; end if;

  if p_action = 'add' then
    perform 1 from public.announcements as announcement where id = p_announcement_id
      and public.sacrament_announcement_is_current(
        announcement.status, announcement.recurrence, announcement.start_date, announcement.end_date,
        announcement.start_time, announcement.end_time
      );
    if not found then raise no_data_found using message = 'This announcement is no longer available.'; end if;
    select planned_element_id into current_block from public.sacrament_announcement_pulls
      where announcement_id = p_announcement_id and meeting_id = p_meeting_id;
    if current_block is not null and current_block <> p_block_id then
      raise invalid_parameter_value using message = 'This announcement is already in another block.';
    end if;
    insert into public.sacrament_announcement_pulls(announcement_id, meeting_id, planned_element_id, sort_order)
      select p_announcement_id, p_meeting_id, p_block_id, coalesce(max(sort_order), 0) + 10
      from public.sacrament_announcement_pulls where planned_element_id = p_block_id
      on conflict (announcement_id, meeting_id) do nothing;
    delete from public.sacrament_announcement_exclusions where announcement_id = p_announcement_id and meeting_id = p_meeting_id;
  elsif p_action = 'remove' then
    delete from public.sacrament_announcement_pulls
      where announcement_id = p_announcement_id and meeting_id = p_meeting_id and planned_element_id = p_block_id;
    if not found then raise no_data_found using message = 'This announcement is no longer in this block.'; end if;
    insert into public.sacrament_announcement_exclusions(announcement_id, meeting_id)
      values(p_announcement_id, p_meeting_id) on conflict (announcement_id, meeting_id) do nothing;
  elsif p_action = 'reorder' then
    select coalesce(array_agg(pull.announcement_id order by pull.sort_order, pull.announcement_id), array[]::uuid[]) into current_order
      from public.sacrament_announcement_pulls as pull join public.announcements as announcement on announcement.id = pull.announcement_id
      where pull.meeting_id = p_meeting_id and pull.planned_element_id = p_block_id
        and public.sacrament_announcement_is_current(
          announcement.status, announcement.recurrence, announcement.start_date, announcement.end_date,
          announcement.start_time, announcement.end_time
        );
    if current_order is not distinct from p_order then return; end if;
    if current_order is distinct from p_expected or p_order is null or
      array(select unnest(current_order) as id order by id) is distinct from array(select unnest(p_order) as id order by id)
    then raise serialization_failure using message = 'The announcements changed. Reload the block before reordering.'; end if;
    update public.sacrament_announcement_pulls as pull set sort_order = requested.position * 10
      from unnest(p_order) with ordinality as requested(id, position)
      where pull.meeting_id = p_meeting_id and pull.planned_element_id = p_block_id and pull.announcement_id = requested.id;
  else
    raise invalid_parameter_value using message = 'Unknown announcement edit.';
  end if;
end;
$$;

revoke all on function public.sync_sacrament_announcements(uuid, uuid), public.sync_sacrament_announcement_blocks(),
  public.sync_sacrament_announcement_on_write(), public.sync_sacrament_announcement_meeting()
  from public, anon, authenticated;
revoke all on function public.edit_sacrament_announcements(uuid, text, uuid, uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.edit_sacrament_announcements(uuid, text, uuid, uuid, uuid[], uuid[]) to authenticated;

-- Seed existing future meetings once. Later writes keep their pulls current.
do $$
declare
  meeting_id uuid;
begin
  for meeting_id in
    select meeting.id from public.meetings as meeting join public.meeting_types as mt on mt.id = meeting.meeting_type_id
    where mt.slug = 'sacrament-meeting' and meeting.stage <> 'archived' and not meeting.cancelled
      and meeting.date >= (now() at time zone 'America/Denver')::date order by meeting.id
  loop
    perform public.sync_sacrament_announcements(meeting_id);
  end loop;
end;
$$;
