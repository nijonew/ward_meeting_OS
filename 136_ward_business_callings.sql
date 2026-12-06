create function public.edit_ward_business_calling(
  p_meeting_id uuid, p_plan_id uuid, p_side text, p_action text,
  p_person_id uuid default null, p_item_id uuid default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  plan public.calling_planning%rowtype;
  person_id uuid;
  item_id uuid;
begin
  perform public.require_people_admin_feature('sacrament_planning');
  perform public.require_people_admin_feature('sacrament_rabnm');
  perform 1 from public.meetings as meeting
    join public.meeting_types as type on type.id = meeting.meeting_type_id
    where meeting.id = p_meeting_id and type.slug = 'sacrament-meeting'
      and meeting.stage <> 'archived' and not meeting.cancelled
    for update of meeting;
  if not found then raise no_data_found using message = 'This meeting is no longer open for Ward Business changes.'; end if;

  if p_side is null or p_side not in ('new_calling', 'release') then
    raise invalid_parameter_value using message = 'Choose a calling or release.';
  end if;
  select * into plan from public.calling_planning where id = p_plan_id for update;
  if not found then raise no_data_found using message = 'This calling change is no longer available.'; end if;
  if plan.announced_meeting_id is not null and plan.announced_meeting_id <> p_meeting_id then
    raise serialization_failure using message = 'This change is assigned to another meeting.';
  end if;

  if p_action = 'place' then
    person_id := case p_side when 'release' then plan.release_person_id
      else case when cardinality(plan.candidate_person_ids) = 1 then plan.candidate_person_ids[1] end end;
    if person_id is null or person_id is distinct from p_person_id then
      raise serialization_failure using message = 'The person on this calling change changed. Reload the meeting and try again.';
    end if;

    if exists (select 1 from public.sacrament_rabnm where meeting_id = p_meeting_id and calling_planning_id = p_plan_id and type = p_side) then return; end if;
    if (p_side = 'new_calling' and plan.calling_status = 'complete') or
       (p_side = 'release' and plan.release_status = 'complete') then
      raise serialization_failure using message = 'This change has already been completed.';
    end if;
    insert into public.sacrament_rabnm(meeting_id, type, calling_id, calling_planning_id, sort_order)
      select p_meeting_id, p_side, plan.calling_id, p_plan_id, coalesce(max(sort_order), 0) + 10
      from public.sacrament_rabnm where meeting_id = p_meeting_id and type = p_side
      returning id into item_id;
    insert into public.sacrament_rabnm_people(rabnm_id, person_id) values (item_id, person_id);
    delete from public.calling_planning_meeting_exclusions
      where meeting_id = p_meeting_id and calling_planning_id = p_plan_id and side = p_side;
    update public.calling_planning set announced_meeting_id = p_meeting_id, updated_at = now(),
      release_status = case when p_side = 'release' then 'complete' else plan.release_status end
      where id = p_plan_id;
  elsif p_action = 'return' then
    select id into item_id from public.sacrament_rabnm where id = p_item_id and meeting_id = p_meeting_id
      and calling_planning_id = p_plan_id and type = p_side for update;
    if not found then
      raise no_data_found using message = 'This calling change is no longer on this meeting.';
    end if;

    delete from public.sacrament_rabnm_people where rabnm_id = item_id;
    delete from public.sacrament_rabnm where id = item_id;
    insert into public.calling_planning_meeting_exclusions(meeting_id, calling_planning_id, side)
      values (p_meeting_id, p_plan_id, p_side) on conflict do nothing;
    update public.calling_planning set updated_at = now(),
      announced_meeting_id = case when exists (
        select 1 from public.sacrament_rabnm where meeting_id = p_meeting_id and calling_planning_id = p_plan_id
      ) then p_meeting_id else null end,
      release_status = case when p_side = 'release' and plan.release_status = 'complete' then 'to_announce' else plan.release_status end
      where id = p_plan_id;
  else
    raise invalid_parameter_value using message = 'Choose whether to add or return this change.';
  end if;
end;
$$;

revoke all on function public.edit_ward_business_calling(uuid, uuid, text, text, uuid, uuid) from public, anon;
grant execute on function public.edit_ward_business_calling(uuid, uuid, text, text, uuid, uuid) to authenticated;
