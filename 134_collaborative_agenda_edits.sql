alter table public.agenda_items add column carried_from_id uuid references public.agenda_items(id) on delete set null;
create unique index agenda_items_carried_from_meeting_key on public.agenda_items(meeting_id, carried_from_id)
  where carried_from_id is not null;

create function public.edit_collaborative_agenda(
  p_meeting_id uuid, p_action text, p_source_id uuid default null,
  p_expected uuid[] default null, p_order uuid[] default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target public.meetings%rowtype;
  feature text;
  stored_order uuid[];
  source public.agenda_items%rowtype;
begin
  select meeting.* into target from public.meetings as meeting
    where id = p_meeting_id and stage <> 'archived' for update;
  if not found then raise no_data_found using message = 'This meeting is no longer open for agenda changes.'; end if;
  select case slug when 'bishopric-meeting' then 'bishopric_meeting_agenda_items'
    when 'ward-council' then 'ward_council_agenda_items'
    when 'youth-council' then 'youth_council_agenda_items' end into feature
    from public.meeting_types where id = target.meeting_type_id;
  if feature is null then raise invalid_parameter_value using message = 'This meeting does not use a collaborative agenda.'; end if;
  perform public.require_people_admin_feature(feature);

  if p_action = 'carry' then
    select item.* into source from public.agenda_items as item
      join public.meetings as meeting on meeting.id = item.meeting_id
      where item.id = p_source_id and meeting.meeting_type_id = target.meeting_type_id and meeting.date < target.date;
    if not found then raise no_data_found using message = 'Choose an item from an earlier meeting of this type.'; end if;
    insert into public.agenda_items(meeting_id, title, body, submitted_by_name, submitted_by_email, time_needed, status, sort_order, carried_from_id)
      select target.id, source.title, source.body, source.submitted_by_name, source.submitted_by_email, source.time_needed,
        'published', coalesce(max(sort_order), 0) + 10, source.id
      from public.agenda_items where meeting_id = target.id
      on conflict (meeting_id, carried_from_id) where carried_from_id is not null do nothing;
  elsif p_action = 'reorder' then
    select coalesce(array_agg(id order by sort_order nulls last, created_at, id), array[]::uuid[]) into stored_order
      from public.agenda_items where meeting_id = target.id;
    if stored_order is not distinct from p_order then return; end if;
    if stored_order is distinct from p_expected or p_order is null or
      array(select unnest(stored_order) as id order by id) is distinct from array(select unnest(p_order) as id order by id)
    then raise serialization_failure using message = 'The agenda changed. Reload it before reordering.'; end if;
    update public.agenda_items as item set sort_order = requested.position * 10
      from unnest(p_order) with ordinality as requested(id, position)
      where item.id = requested.id and item.meeting_id = target.id;
  else
    raise invalid_parameter_value using message = 'Unknown agenda edit.';
  end if;
end;
$$;

revoke all on function public.edit_collaborative_agenda(uuid, text, uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.edit_collaborative_agenda(uuid, text, uuid, uuid[], uuid[]) to authenticated;
