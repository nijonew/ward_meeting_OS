create or replace function public.patch_sacrament_agenda_notes(p_meeting_id uuid, p_changes jsonb)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  target_type uuid;
  format text;
  change jsonb;
  field_key text;
  field_kind text;
  person_set boolean;
  text_set boolean;
  current_person uuid;
  current_text text;
begin
  perform public.require_people_admin_feature('sacrament_planning');
  select meeting.meeting_type_id into target_type from public.meetings as meeting
    join public.meeting_types as type on type.id = meeting.meeting_type_id
    where meeting.id = p_meeting_id and type.slug = 'sacrament-meeting' and meeting.stage <> 'archived'
    for update of meeting;
  if not found then raise no_data_found using message = 'This meeting is no longer open for agenda changes.'; end if;

  select special_format into format from public.sacrament_planning where meeting_id = p_meeting_id;
  for change in select value from jsonb_array_elements(p_changes)
  loop
    field_key := change->>'element_key';
    person_set := change ? 'person_id';
    text_set := change ? 'text_value';
    if exists (select 1 from public.meeting_planned_elements where meeting_id = p_meeting_id) then
      select element.resolution_kind into field_kind from public.meeting_planned_elements as planned
        join public.meeting_elements as element on element.id = planned.element_id
        where planned.meeting_id = p_meeting_id and element.key = field_key;
    else
      select element.resolution_kind into field_kind from public.meeting_templates as template
        join public.meeting_elements as element on element.id = template.element_id
        where template.meeting_type_id = target_type and template.format_key = coalesce(format, 'standard')
          and element.key = field_key;
    end if;
    if field_kind is null or field_kind not in ('free_text','person_and_text')
      or (person_set and field_kind = 'free_text') or not (person_set or text_set) then
      raise invalid_parameter_value using message = 'This note field is no longer on the agenda.';
    end if;

    select person_id, text_value into current_person, current_text
      from public.meeting_element_notes
      where meeting_id = p_meeting_id and element_key = field_key
      for update;
    if (person_set and change ? 'expected_person_id'
        and current_person is distinct from (change->>'expected_person_id')::uuid)
      or (text_set and change ? 'expected_text_value'
        and nullif(current_text, '') is distinct from change->>'expected_text_value') then
      raise serialization_failure using message = 'An agenda note changed. Reload the agenda before saving.';
    end if;

    insert into public.meeting_element_notes as note(meeting_id, element_key, person_id, text_value, updated_at)
      values(p_meeting_id, field_key, (change->>'person_id')::uuid, change->>'text_value', now())
      on conflict (meeting_id, element_key) do update set
        person_id = case when person_set then excluded.person_id else note.person_id end,
        text_value = case when text_set then excluded.text_value else note.text_value end,
        updated_at = now()
      where (person_set and note.person_id is distinct from excluded.person_id)
         or (text_set and note.text_value is distinct from excluded.text_value);

    delete from public.meeting_element_notes where meeting_id = p_meeting_id and element_key = field_key
      and person_id is null and text_value is null;
  end loop;
end;
$$;

revoke all on function public.patch_sacrament_agenda_notes(uuid, jsonb) from public, anon;
grant execute on function public.patch_sacrament_agenda_notes(uuid, jsonb) to authenticated;
