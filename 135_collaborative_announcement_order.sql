create function public.save_collaborative_announcement_order(
  p_meeting_id uuid, p_version jsonb, p_order uuid[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  planning_feature text;
  meeting_label text;
  stored jsonb;
begin
  select case type.slug
    when 'bishopric-meeting' then 'bishopric_meeting_planning'
    when 'ward-council' then 'ward_council_planning'
    when 'youth-council' then 'youth_council_planning'
  end, case type.slug
    when 'bishopric-meeting' then 'Bishopric Meeting'
    when 'ward-council' then 'Ward Council Meeting'
    when 'youth-council' then 'Youth Council Meeting'
  end into planning_feature, meeting_label
  from public.meetings as meeting join public.meeting_types as type on type.id = meeting.meeting_type_id
  where meeting.id = p_meeting_id and meeting.stage <> 'archived'
  for update of meeting;
  if planning_feature is null then
    raise no_data_found using message = 'This meeting is no longer open for announcement changes.';
  end if;
  perform public.require_people_admin_feature(planning_feature);

  if p_order is null or cardinality(p_order) <> (select count(distinct id) from unnest(p_order) as ids(id)) then
    raise invalid_parameter_value using message = 'Choose a valid announcement order.';
  end if;

  select coalesce(jsonb_object_agg(announcement_id, sort_order), '{}'::jsonb) into stored
    from public.collaborative_announcement_order where meeting_id = p_meeting_id;
  if stored is distinct from p_version then
    raise serialization_failure using message = 'The announcement order changed. Reload it before reordering.';
  end if;

  if exists (
    select 1 from unnest(p_order) as requested(id)
    where not exists (
      select 1 from public.announcements as announcement
      where announcement.id = requested.id and announcement.status = 'published'
        and meeting_label = any(regexp_split_to_array(announcement.where_announced, ',\s*'))
    )
  ) then
    raise serialization_failure using message = 'The announcements changed. Reload them before reordering.';
  end if;

  insert into public.collaborative_announcement_order(meeting_id, announcement_id, sort_order)
    select p_meeting_id, requested.id, requested.position * 10
    from unnest(p_order) with ordinality as requested(id, position)
    on conflict (meeting_id, announcement_id) do update set sort_order = excluded.sort_order;
end;
$$;

revoke all on function public.save_collaborative_announcement_order(uuid, jsonb, uuid[]) from public, anon;
grant execute on function public.save_collaborative_announcement_order(uuid, jsonb, uuid[]) to authenticated;
