-- Apply before deploying the Start recognition and advancement workspace.
create or replace function public.edit_rabnm_plan(
  p_action text,
  p_plan_id uuid default null,
  p_meeting_id uuid default null,
  p_type text default null,
  p_detail text default null,
  p_event_date date default null,
  p_planned_date date default null,
  p_baby_name text default null,
  p_person_ids uuid[] default '{}'::uuid[]
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  plan public.sacrament_rabnm_planning%rowtype;
  item_id uuid;
begin
  if not exists (
    select 1 from public.people as person
    join public.callings as calling on calling.current_holder_id = person.id
    join public.calling_features as grant_row on grant_row.calling_id = calling.id
    where person.profile_id = auth.uid() and calling.active
      and grant_row.feature_key = 'sacrament_rabnm'
  ) then
    raise insufficient_privilege using message = 'You can’t manage recognitions and advancements.';
  end if;

  if p_action = 'create' then
    insert into public.sacrament_rabnm_planning (type, detail, event_date, planned_meeting_date, baby_name)
      values (p_type, p_detail, p_event_date, p_planned_date, p_baby_name)
      returning id into item_id;
    insert into public.sacrament_rabnm_planning_people (rabnm_planning_id, person_id)
      select distinct item_id, person_id from unnest(p_person_ids) as selected(person_id);
    return item_id;
  end if;

  if p_action in ('place', 'return') then
    perform 1 from public.meetings as meeting
    join public.meeting_types as meeting_type on meeting_type.id = meeting.meeting_type_id
    where meeting.id = p_meeting_id and meeting_type.slug = 'sacrament-meeting' and meeting.stage <> 'archived'
    for update of meeting;
    if not found then
      raise insufficient_privilege using message = 'This meeting is unavailable for editing.';
    end if;
  end if;

  select * into plan from public.sacrament_rabnm_planning where id = p_plan_id for update;
  if not found then
    raise no_data_found using message = 'This planning item is no longer available.';
  end if;

  case p_action
    when 'remove' then
      if plan.announced_meeting_id is not null then
        raise invalid_parameter_value using message = 'Return this item to the queue before removing it.';
      end if;
      delete from public.sacrament_rabnm_planning where id = plan.id;
    when 'place' then
      if plan.announced_meeting_id = p_meeting_id then return plan.id; end if;
      if plan.announced_meeting_id is not null then
        raise invalid_parameter_value using message = 'This item is already on another meeting.';
      end if;
      insert into public.sacrament_rabnm (
        meeting_id, type, detail, event_date, baby_name, sort_order, rabnm_planning_id
      ) select p_meeting_id, plan.type, plan.detail, plan.event_date, plan.baby_name,
          coalesce(max(sort_order), 0) + 10, plan.id
        from public.sacrament_rabnm where meeting_id = p_meeting_id and type = plan.type
        returning id into item_id;
      insert into public.sacrament_rabnm_people (rabnm_id, person_id)
        select distinct item_id, person_id from public.sacrament_rabnm_planning_people where rabnm_planning_id = plan.id;
      update public.sacrament_rabnm_planning set announced_meeting_id = p_meeting_id, updated_at = now() where id = plan.id;
    when 'return' then
      if plan.announced_meeting_id is null then return plan.id; end if;
      if plan.announced_meeting_id is distinct from p_meeting_id then
        raise invalid_parameter_value using message = 'This item belongs to another meeting.';
      end if;
      delete from public.sacrament_rabnm_people as link using public.sacrament_rabnm as item
        where link.rabnm_id = item.id and item.meeting_id = p_meeting_id and item.rabnm_planning_id = plan.id;
      delete from public.sacrament_rabnm where meeting_id = p_meeting_id and rabnm_planning_id = plan.id;
      update public.sacrament_rabnm_planning set announced_meeting_id = null, updated_at = now() where id = plan.id;
    else
      raise invalid_parameter_value using message = 'Unknown planning action.';
  end case;
  return plan.id;
end;
$$;

revoke all on function public.edit_rabnm_plan(text, uuid, uuid, text, text, date, date, text, uuid[]) from public;
grant execute on function public.edit_rabnm_plan(text, uuid, uuid, text, text, date, date, text, uuid[]) to authenticated;
