create function public.lock_sacrament_planning_meeting(p_meeting_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  type_id uuid;
begin
  perform public.require_people_admin_feature('sacrament_planning');
  select meeting.meeting_type_id into type_id from public.meetings as meeting
    join public.meeting_types as meeting_type on meeting_type.id = meeting.meeting_type_id
    where meeting.id = p_meeting_id and meeting_type.slug = 'sacrament-meeting' and meeting.stage <> 'archived'
    for update of meeting;
  if not found then
    raise insufficient_privilege using message = 'This Sacrament Meeting is no longer open for planning.';
  end if;
  return type_id;
end;
$$;

create function public.apply_sacrament_meeting_format(p_meeting_id uuid, p_format text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  type_id uuid := public.lock_sacrament_planning_meeting(p_meeting_id);
begin
  if p_format is null or p_format not in (
    'standard', 'testimony_meeting', 'stake_conference', 'general_conference', 'primary_program',
    'christmas_meeting', 'easter_meeting', 'missionary_speaker', 'stake_speakers', 'baby_blessing'
  ) then raise invalid_parameter_value using message = 'Choose a valid Sacrament Meeting format.'; end if;

  -- Use the same format lock as the template editors and publishing.
  perform pg_advisory_xact_lock(hashtextextended('meeting-template:' || type_id::text || ':' || p_format, 0));

  insert into public.sacrament_planning(meeting_id, special_format, updated_at)
    values(p_meeting_id, p_format, now())
    on conflict (meeting_id) do update set special_format = excluded.special_format, updated_at = excluded.updated_at;

  with ordered_template as (
    select element_id, sort_order, slot_count,
      row_number() over (partition by element_id order by sort_order, id) as occurrence
    from public.meeting_templates where meeting_type_id = type_id and format_key = p_format
  ), existing as (
    select element_id, count(*) as occurrences
    from public.meeting_planned_elements where meeting_id = p_meeting_id group by element_id
  )
  insert into public.meeting_planned_elements(meeting_id, element_id, sort_order, slot_count)
    select p_meeting_id, template.element_id, template.sort_order, template.slot_count from ordered_template as template
    left join existing on existing.element_id = template.element_id
    where template.occurrence > coalesce(existing.occurrences, 0);

  insert into public.sacrament_program_items(meeting_id, item_key, sort_order)
    select p_meeting_id, template.item_key, template.sort_order from public.sacrament_program_templates as template
    where template.format_key = p_format and not exists (
      select 1 from public.sacrament_program_items as item
      where item.meeting_id = p_meeting_id and item.item_key = template.item_key
    );
end;
$$;

create function public.change_sacrament_visitor(
  p_meeting_id uuid,
  p_action text,
  p_visitor_id uuid default null,
  p_person_id uuid default null,
  p_guest_name text default null,
  p_expected_person_id uuid default null,
  p_expected_guest_name text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  prior public.sacrament_visiting_authorities%rowtype;
  visitor_name text := nullif(btrim(p_guest_name), '');
begin
  perform public.lock_sacrament_planning_meeting(p_meeting_id);

  if p_action in ('edit', 'remove') then
    select * into prior from public.sacrament_visiting_authorities
      where id = p_visitor_id and meeting_id = p_meeting_id for update;
    if not found then raise no_data_found using message = 'This visitor is no longer on the agenda.'; end if;
    if prior.person_id is distinct from p_expected_person_id or prior.guest_name is distinct from p_expected_guest_name then
      raise serialization_failure using message = 'This visitor changed. Reload the agenda and review your edit.';
    end if;
  end if;

  if p_action = 'remove' then
    delete from public.sacrament_visiting_authorities where id = prior.id and meeting_id = p_meeting_id;
    return;
  end if;

  if p_action is null or p_action not in ('add', 'edit') or
    (p_person_id is null) = (visitor_name is null) or char_length(visitor_name) > 200
  then raise invalid_parameter_value using message = 'Choose one person or enter a guest name.'; end if;

  -- A previously assigned visitor can be kept after their calling changes.
  if p_person_id is not null and p_person_id is distinct from prior.person_id and not exists (
    select 1 from public.people as person join public.callings as calling on calling.current_holder_id = person.id
    where person.id = p_person_id and person.active and person.archived_at is null and calling.active and (
      calling.name in ('Stake President', 'Stake Presidency First Counselor', 'Stake Presidency Second Counselor')
      or calling.name ilike 'Stake High Councilor%'
    )
  ) then
    raise invalid_parameter_value using message = 'Choose an eligible visiting authority or enter a guest name.';
  end if;

  if p_action = 'edit' then
    update public.sacrament_visiting_authorities as visitor
      set person_id = p_person_id, guest_name = visitor_name
      where visitor.id = prior.id and visitor.meeting_id = p_meeting_id;
  else
    insert into public.sacrament_visiting_authorities(meeting_id, person_id, guest_name, sort_order)
      select p_meeting_id, p_person_id, visitor_name, coalesce(max(visitor.sort_order), 0) + 10
      from public.sacrament_visiting_authorities as visitor where visitor.meeting_id = p_meeting_id;
  end if;
end;
$$;

revoke all on function public.lock_sacrament_planning_meeting(uuid),
  public.apply_sacrament_meeting_format(uuid, text),
  public.change_sacrament_visitor(uuid, text, uuid, uuid, text, uuid, text) from public, anon;
grant execute on function public.lock_sacrament_planning_meeting(uuid),
  public.apply_sacrament_meeting_format(uuid, text),
  public.change_sacrament_visitor(uuid, text, uuid, uuid, text, uuid, text) to authenticated;
