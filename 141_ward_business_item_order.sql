create function public.save_ward_business_item_order(p_meeting_id uuid, p_type text, p_expected uuid[], p_order uuid[])
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  stored uuid[];
begin
  perform public.require_people_admin_feature('sacrament_planning');
  perform public.require_people_admin_feature('sacrament_rabnm');
  perform 1 from public.meetings as meeting
    join public.meeting_types as type on type.id = meeting.meeting_type_id
    where meeting.id = p_meeting_id and type.slug = 'sacrament-meeting'
      and meeting.stage <> 'archived' and not meeting.cancelled
    for update of meeting;
  if not found then raise no_data_found using message = 'This meeting is no longer open for Ward Business changes.'; end if;
  if p_type is null or p_type not in ('release','new_calling','recognition','advancement','baptism','new_member','baby_blessing') then
    raise invalid_parameter_value using message = 'Choose a Ward Business section.';
  end if;
  select coalesce(array_agg(id order by sort_order nulls last, id), array[]::uuid[]) into stored
    from public.sacrament_rabnm where meeting_id = p_meeting_id and type = p_type;
  if stored is not distinct from p_order then return; end if;
  if stored is distinct from p_expected or p_order is null or
    array(select unnest(stored) as id order by id) is distinct from array(select unnest(p_order) as id order by id) then
    raise serialization_failure using message = 'These Ward Business items changed. Reload them before reordering.';
  end if;
  update public.sacrament_rabnm as item set sort_order = requested.position * 10
    from unnest(p_order) with ordinality as requested(id, position)
    where item.id = requested.id and item.meeting_id = p_meeting_id and item.type = p_type;
end;
$$;

revoke all on function public.save_ward_business_item_order(uuid, text, uuid[], uuid[]) from public, anon;
grant execute on function public.save_ward_business_item_order(uuid, text, uuid[], uuid[]) to authenticated;
