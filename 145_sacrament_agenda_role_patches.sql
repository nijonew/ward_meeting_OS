create function public.save_sacrament_agenda_roles(p_meeting_id uuid, p_changes jsonb)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  target_type uuid;
  format text;
  planned boolean;
  change record;
  existing_person uuid;
  existing_guest text;
begin
  perform public.require_people_admin_feature('sacrament_planning');
  select meeting.meeting_type_id into target_type from public.meetings as meeting
    join public.meeting_types as type on type.id = meeting.meeting_type_id
    where meeting.id = p_meeting_id and type.slug = 'sacrament-meeting' and meeting.stage <> 'archived'
    for update of meeting;
  if not found then raise no_data_found using message = 'This meeting is no longer open for agenda changes.'; end if;

  select special_format into format from public.sacrament_planning where meeting_id = p_meeting_id;
  select exists(select 1 from public.meeting_planned_elements where meeting_id = p_meeting_id) into planned;
  for change in
    select * from jsonb_to_recordset(p_changes) as requested(
      role text, assigned_to_id uuid, guest_name text, expected_person_id uuid, expected_guest_name text
    )
  loop
    if not exists (
      select 1 from public.meeting_elements as element
      where ((element.key = change.role and element.resolution_kind = 'person_role') or
        (element.key = 'recognize_music' and change.role in ('chorister','organist')))
        and (case when planned then exists (
          select 1 from public.meeting_planned_elements where meeting_id = p_meeting_id and element_id = element.id
        ) else exists (
          select 1 from public.meeting_templates where meeting_type_id = target_type and element_id = element.id
            and format_key = coalesce(format,'standard')
        ) end)
    ) then raise invalid_parameter_value using message = 'This role is no longer on the agenda.'; end if;

    select assigned_to_id, guest_name into existing_person, existing_guest
      from public.sacrament_assignments where meeting_id = p_meeting_id and role = change.role
      order by id desc limit 1 for update;
    if existing_person is not distinct from change.assigned_to_id and existing_guest is not distinct from change.guest_name then
      continue;
    end if;
    if existing_person is distinct from change.expected_person_id or existing_guest is distinct from change.expected_guest_name then
      raise serialization_failure using message = 'An assignment changed. Reload the agenda before saving.';
    end if;

    delete from public.sacrament_assignments where meeting_id = p_meeting_id and role = change.role;
    if change.assigned_to_id is not null or change.guest_name is not null then
      insert into public.sacrament_assignments(meeting_id, role, assigned_to_id, guest_name)
        values(p_meeting_id, change.role, change.assigned_to_id, change.guest_name);
    end if;
  end loop;
end;
$$;

revoke all on function public.save_sacrament_agenda_roles(uuid, jsonb) from public, anon;
grant execute on function public.save_sacrament_agenda_roles(uuid, jsonb) to authenticated;
