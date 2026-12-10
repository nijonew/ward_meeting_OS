-- Write-in names for Bishopric Meeting / Ward Council / Youth Council
-- agenda roles (prayers, and any other person_role element on those three
-- types), 2026-12-10.
--
-- Sacrament Meeting has been able to take a write-in for a role since
-- migration 064 added sacrament_assignments.guest_name. The other three
-- meeting types write through bishopric_assignments, which had no such
-- column, so their person pickers could offer the roster but never accept
-- a name that wasn't on it -- the one place the app's person fields
-- couldn't behave the same as everywhere else.
--
-- Two parts: the column, and the save RPC, which has to learn about the
-- guest name so that (a) it can store it and (b) its optimistic-concurrency
-- check covers it. Without the second half the column would exist and
-- nothing would ever write to it.
--
-- Idempotent: the column add is `if not exists`, and the function is
-- dropped at its old signature then created at the new one, so a re-run is
-- a no-op rather than leaving two overloads behind.

alter table public.bishopric_assignments add column if not exists guest_name text;

-- The 6-argument version is replaced outright, not left alongside. Leaving
-- it would create an overload, and PostgREST would then have to guess which
-- one an RPC call meant.
drop function if exists public.save_collaborative_agenda_field(uuid, text, uuid, text, uuid, text);

create or replace function public.save_collaborative_agenda_field(
  p_meeting_id uuid, p_key text,
  p_expected_person uuid, p_expected_text text, p_expected_guest text,
  p_person uuid, p_text text, p_guest text
)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  type_id uuid;
  feature text;
  kind text;
  current_person uuid;
  current_text text;
  current_guest text;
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
  -- Only a person_role writes to bishopric_assignments, and that is the
  -- only table here with a guest column. A person_and_text element stores
  -- its person in meeting_element_notes, which has nowhere to put one.
  if kind <> 'person_role' and p_guest is not null then
    raise invalid_parameter_value using message = 'This field does not accept a write-in name.';
  end if;
  -- A role is filled by a member or by a write-in, never both -- the field
  -- submits exactly one, and storing both would make the display ambiguous.
  if p_person is not null and p_guest is not null then
    raise invalid_parameter_value using message = 'Choose a person or write in a name, not both.';
  end if;

  if kind = 'person_role' then
    select assigned_to_id, guest_name into current_person, current_guest from public.bishopric_assignments
      where meeting_id = p_meeting_id and role = p_key;
  else
    select person_id, text_value into current_person, current_text from public.meeting_element_notes
      where meeting_id = p_meeting_id and element_key = p_key;
  end if;
  if current_person is not distinct from p_person and current_text is not distinct from p_text
    and current_guest is not distinct from p_guest then return; end if;
  if current_person is distinct from p_expected_person or current_text is distinct from p_expected_text
    or current_guest is distinct from p_expected_guest then
    raise serialization_failure using message = 'This agenda field changed. Reload it before saving.';
  end if;
  if p_person is not null and p_person is distinct from current_person and not exists (
    select 1 from public.people where id = p_person and active and archived_at is null
  ) then raise invalid_parameter_value using message = 'Choose an active person.'; end if;

  if kind = 'person_role' then
    delete from public.bishopric_assignments where meeting_id = p_meeting_id and role = p_key;
    if p_person is not null or p_guest is not null then
      insert into public.bishopric_assignments(meeting_id, role, assigned_to_id, guest_name)
        values(p_meeting_id, p_key, p_person, p_guest);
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

revoke all on function public.save_collaborative_agenda_field(uuid, text, uuid, text, text, uuid, text, text) from public, anon;
grant execute on function public.save_collaborative_agenda_field(uuid, text, uuid, text, text, uuid, text, text) to authenticated;
