create function public.save_collaborative_agenda_field(
  p_meeting_id uuid, p_key text, p_expected_person uuid, p_expected_text text, p_person uuid, p_text text
)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  type_id uuid;
  feature text;
  kind text;
  current_person uuid;
  current_text text;
begin
  select meeting.meeting_type_id, case type.slug
    when 'bishopric-meeting' then 'bishopric_meeting_planning'
    when 'ward-council' then 'ward_council_planning'
    when 'youth-council' then 'youth_council_planning' end
  into type_id, feature from public.meetings as meeting join public.meeting_types as type on type.id = meeting.meeting_type_id
  where meeting.id = p_meeting_id and meeting.stage <> 'archived' and not meeting.cancelled
  for update of meeting;
  if feature is null then raise no_data_found using message = 'This meeting is no longer open for agenda changes.'; end if;
  perform public.require_people_admin_feature(feature);

  if exists (select 1 from public.meeting_planned_elements where meeting_id = p_meeting_id) then
    select element.resolution_kind into kind from public.meeting_planned_elements as planned
      join public.meeting_elements as element on element.id = planned.element_id
      where planned.meeting_id = p_meeting_id and element.key = p_key;
  else
    select element.resolution_kind into kind from public.meeting_templates as template
      join public.meeting_elements as element on element.id = template.element_id
      where template.meeting_type_id = type_id and template.format_key is null and element.key = p_key;
  end if;
  if kind is null or kind not in ('person_role', 'free_text', 'person_and_text') then
    raise no_data_found using message = 'This field is no longer on the meeting agenda.';
  end if;
  if (kind = 'person_role' and p_text is not null) or (kind = 'free_text' and p_person is not null) then
    raise invalid_parameter_value using message = 'This field does not accept that value.';
  end if;
  if kind = 'person_role' then
    select assigned_to_id into current_person from public.bishopric_assignments
      where meeting_id = p_meeting_id and role = p_key;
  else
    select person_id, text_value into current_person, current_text from public.meeting_element_notes
      where meeting_id = p_meeting_id and element_key = p_key;
  end if;
  if current_person is not distinct from p_person and current_text is not distinct from p_text then return; end if;
  if current_person is distinct from p_expected_person or current_text is distinct from p_expected_text then
    raise serialization_failure using message = 'This agenda field changed. Reload it before saving.';
  end if;
  if p_person is not null and p_person is distinct from current_person and not exists (
    select 1 from public.people where id = p_person and active and archived_at is null
  ) then raise invalid_parameter_value using message = 'Choose an active person.'; end if;

  if kind = 'person_role' then
    delete from public.bishopric_assignments where meeting_id = p_meeting_id and role = p_key;
    if p_person is not null then
      insert into public.bishopric_assignments(meeting_id, role, assigned_to_id) values(p_meeting_id, p_key, p_person);
    end if;
  elsif p_person is null and p_text is null then
    delete from public.meeting_element_notes where meeting_id = p_meeting_id and element_key = p_key;
  else
    insert into public.meeting_element_notes(meeting_id, element_key, person_id, text_value)
      values(p_meeting_id, p_key, p_person, p_text)
      on conflict (meeting_id, element_key) do update set person_id = excluded.person_id, text_value = excluded.text_value;
  end if;
end;
$$;

revoke all on function public.save_collaborative_agenda_field(uuid, text, uuid, text, uuid, text) from public, anon;
grant execute on function public.save_collaborative_agenda_field(uuid, text, uuid, text, uuid, text) to authenticated;
