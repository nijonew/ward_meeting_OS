-- Apply before deploying the Start calling planning workspace.
create or replace function public.announce_calling_change(p_plan_id uuid, p_meeting_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  plan public.calling_planning%rowtype;
  side record;
  item_id uuid;
  candidate_id uuid;
  release_ready boolean;
begin
  if not exists (
    select 1 from public.people as person
    join public.callings as calling on calling.current_holder_id = person.id
    join public.calling_features as feature on feature.calling_id = calling.id
    where person.profile_id = auth.uid() and calling.active and feature.feature_key = 'calling_planning'
  ) then
    raise insufficient_privilege using message = 'Your account cannot manage calling planning.';
  end if;

  perform 1 from public.meetings as meeting
  join public.meeting_types as meeting_type on meeting_type.id = meeting.meeting_type_id
  where meeting.id = p_meeting_id and meeting_type.slug = 'sacrament-meeting'
    and meeting.stage <> 'archived' and not meeting.cancelled
    and meeting.date >= (now() at time zone 'America/Denver')::date
  for update of meeting;
  if not found then
    raise invalid_parameter_value using message = 'Choose an upcoming Sacrament Meeting.';
  end if;

  select * into plan from public.calling_planning where id = p_plan_id for update;
  if not found then
    raise no_data_found using message = 'This calling change is no longer available.';
  end if;
  if plan.announced_meeting_id = p_meeting_id then return plan.id; end if;
  if plan.announced_meeting_id is not null then
    raise invalid_parameter_value using message = 'This calling change is already on another meeting.';
  end if;

  if cardinality(plan.candidate_person_ids) = 1 then
    candidate_id := plan.candidate_person_ids[1];
  end if;
  release_ready := plan.release_status = 'to_announce' and plan.release_person_id is not null;
  if not release_ready and (plan.calling_status <> 'to_announce' or candidate_id is null) then
    raise invalid_parameter_value using message = 'Choose a candidate or a person to release before announcing this change.';
  end if;

  for side in
    select 'new_calling' as kind, candidate_id as person_id
      where plan.calling_status = 'to_announce' and candidate_id is not null
    union all
    select 'release', plan.release_person_id where release_ready
  loop
    insert into public.sacrament_rabnm (meeting_id, type, calling_id, calling_planning_id, sort_order)
    select p_meeting_id, side.kind, plan.calling_id, plan.id, coalesce(max(sort_order), 0) + 10
    from public.sacrament_rabnm where meeting_id = p_meeting_id and type = side.kind
    returning id into item_id;

    insert into public.sacrament_rabnm_people (rabnm_id, person_id) values (item_id, side.person_id);
    delete from public.calling_planning_meeting_exclusions
      where calling_planning_id = plan.id and meeting_id = p_meeting_id and calling_planning_meeting_exclusions.side = side.kind;
  end loop;

  if release_ready then
    update public.callings set current_holder_id = null
      where id = plan.calling_id and current_holder_id = plan.release_person_id;
  end if;
  if plan.calling_status in ('to_record', 'complete') and candidate_id is not null then
    update public.callings set current_holder_id = candidate_id where id = plan.calling_id;
  end if;
  update public.calling_planning set announced_meeting_id = p_meeting_id, updated_at = now(),
    release_status = case when release_ready then 'complete' else plan.release_status end
    where id = plan.id;
  return plan.id;
end;
$$;

revoke all on function public.announce_calling_change(uuid, uuid) from public;
grant execute on function public.announce_calling_change(uuid, uuid) to authenticated;
