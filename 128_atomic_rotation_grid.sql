-- Save only edited cells and preserve the batch if a meeting or its assignment changed.
create or replace function public.save_rotation_grid(p_type text, p_edits jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  edit record;
  type_id uuid;
  existing_person uuid;
  new_person uuid;
  cleared_vacant integer := 0;
begin
  if not exists (
    select 1 from public.people as person
    join public.callings as calling on calling.current_holder_id = person.id
    join public.calling_features as grant_row on grant_row.calling_id = calling.id
    where person.profile_id = auth.uid() and calling.active and grant_row.feature_key = 'rotations'
  ) then
    raise insufficient_privilege using message = 'You can’t manage assignment rotations.';
  end if;

  for edit in
    select * from jsonb_to_recordset(p_edits)
      as cell(meeting_id uuid, role text, calling_id uuid, expected_person_id uuid)
    order by meeting_id, role
  loop
    select meeting.meeting_type_id into type_id
      from public.meetings as meeting join public.meeting_types as mt on mt.id = meeting.meeting_type_id
      where meeting.id = edit.meeting_id and mt.slug = p_type and meeting.stage <> 'archived'
        and not meeting.cancelled and meeting.date >= (now() at time zone 'America/Denver')::date
      for update of meeting;
    if not found then
      raise invalid_parameter_value using message = 'A meeting is no longer open for assignments.';
    end if;

    if edit.role is null or not (case p_type
      when 'sacrament-meeting' then edit.role in ('conducting', 'chorister', 'organist')
      when 'bishopric-meeting' then edit.role in ('opening_prayer', 'closing_prayer', 'spiritual_thought', 'handbook_training')
      when 'ward-council' then edit.role in ('opening_prayer', 'closing_prayer', 'spiritual_thought')
      when 'youth-council' then edit.role in ('opening_prayer', 'closing_prayer', 'spiritual_thought')
      else false
    end) then
      raise invalid_parameter_value using message = 'This meeting does not support that role.';
    end if;

    new_person := null;
    if edit.calling_id is not null then
      select calling.current_holder_id into new_person
        from public.callings as calling where calling.id = edit.calling_id and calling.active and (
          (p_type = 'sacrament-meeting' and edit.role = 'conducting'
            and calling.name in ('Bishop', 'Bishopric First Counselor', 'Bishopric Second Counselor'))
          or (edit.role <> 'conducting' and exists (
            select 1 from public.rotations as rotation join public.rotation_members as member on member.rotation_id = rotation.id
            where rotation.meeting_type_id = type_id and rotation.element_key = edit.role and member.calling_id = calling.id
          ))
        );
      if not found then
        raise invalid_parameter_value using message = 'A calling is no longer eligible for its role. Reload the grid and review your changes.';
      end if;
      if new_person is null then cleared_vacant := cleared_vacant + 1; end if;
    end if;

    if edit.role in ('spiritual_thought', 'handbook_training') then
      select person_id into existing_person from public.meeting_element_notes
        where meeting_id = edit.meeting_id and element_key = edit.role for update;
    elsif p_type = 'sacrament-meeting' then
      select assigned_to_id into existing_person from public.sacrament_assignments
        where meeting_id = edit.meeting_id and role = edit.role limit 1 for update;
    else
      select assigned_to_id into existing_person from public.bishopric_assignments
        where meeting_id = edit.meeting_id and role = edit.role limit 1 for update;
    end if;

    if existing_person is not distinct from new_person then continue; end if;
    if existing_person is distinct from edit.expected_person_id then
      raise serialization_failure using message = 'An assignment changed while you were editing. Reload the grid and review your changes.';
    end if;

    if edit.role in ('spiritual_thought', 'handbook_training') then
      insert into public.meeting_element_notes(meeting_id, element_key, person_id)
        values(edit.meeting_id, edit.role, new_person)
        on conflict (meeting_id, element_key) do update set person_id = excluded.person_id;
    elsif p_type = 'sacrament-meeting' then
      delete from public.sacrament_assignments where meeting_id = edit.meeting_id and role = edit.role;
      if new_person is not null then
        insert into public.sacrament_assignments(meeting_id, role, assigned_to_id) values(edit.meeting_id, edit.role, new_person);
      end if;
    else
      delete from public.bishopric_assignments where meeting_id = edit.meeting_id and role = edit.role;
      if new_person is not null then
        insert into public.bishopric_assignments(meeting_id, role, assigned_to_id) values(edit.meeting_id, edit.role, new_person);
      end if;
    end if;
  end loop;

  return cleared_vacant;
end;
$$;

revoke all on function public.save_rotation_grid(text, jsonb) from public;
grant execute on function public.save_rotation_grid(text, jsonb) to authenticated;

create or replace function public.reorder_rotation_members(p_rotation_id uuid, p_members uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_members uuid[];
begin
  if not exists (
    select 1 from public.people as person
    join public.callings as calling on calling.current_holder_id = person.id
    join public.calling_features as grant_row on grant_row.calling_id = calling.id
    where person.profile_id = auth.uid() and calling.active and grant_row.feature_key = 'rotations'
  ) then
    raise insufficient_privilege using message = 'You can’t manage assignment rotations.';
  end if;

  perform 1 from public.rotations where id = p_rotation_id for update;
  if not found then raise no_data_found using message = 'This rotation no longer exists.'; end if;

  select coalesce(array_agg(id order by id), '{}'::uuid[]) into current_members
    from public.rotation_members where rotation_id = p_rotation_id;
  if current_members is distinct from array(select id from unnest(p_members) as requested(id) order by id) then
    raise serialization_failure using message = 'The rotation members changed. Reload the list before reordering.';
  end if;

  update public.rotation_members as member
    set sort_order = (requested.position - 1) * 10
    from unnest(p_members) with ordinality as requested(id, position)
    where member.id = requested.id and member.rotation_id = p_rotation_id;
end;
$$;

revoke all on function public.reorder_rotation_members(uuid, uuid[]) from public;
grant execute on function public.reorder_rotation_members(uuid, uuid[]) to authenticated;

create or replace function public.apply_rotation_batch(
  p_type text, p_assignments jsonb, p_rotation_id uuid default null, p_next_index integer default null
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  cell record;
  rotation_row public.rotations%rowtype;
  row_changed integer;
  overwritten integer := 0;
begin
  if not exists (
    select 1 from public.people as person
    join public.callings as calling on calling.current_holder_id = person.id
    join public.calling_features as grant_row on grant_row.calling_id = calling.id
    where person.profile_id = auth.uid() and calling.active and grant_row.feature_key = 'rotations'
  ) then
    raise insufficient_privilege using message = 'You can’t manage assignment rotations.';
  end if;

  if p_rotation_id is not null then
    select * into rotation_row from public.rotations where id = p_rotation_id for update;
    if not found then raise no_data_found using message = 'This rotation no longer exists.'; end if;
    if p_next_index is null or p_next_index < 0 then
      raise invalid_parameter_value using message = 'Invalid rotation position.';
    end if;
  end if;

  for cell in
    select * from jsonb_to_recordset(p_assignments) as assignment(meeting_id uuid, role text, person_id uuid)
    order by meeting_id, role
  loop
    perform 1 from public.meetings as meeting join public.meeting_types as mt on mt.id = meeting.meeting_type_id
      where meeting.id = cell.meeting_id and mt.slug = p_type and meeting.stage <> 'archived'
        and not meeting.cancelled and meeting.date >= (now() at time zone 'America/Denver')::date
        and (p_rotation_id is null or meeting.meeting_type_id = rotation_row.meeting_type_id)
      for update of meeting;
    if not found then
      raise invalid_parameter_value using message = 'A meeting is no longer open for assignments.';
    end if;

    if cell.person_id is null or cell.role is null or (p_rotation_id is null and
      (p_type <> 'sacrament-meeting' or cell.role not in ('presiding', 'conducting'))) or
      (p_rotation_id is not null and (cell.role <> rotation_row.element_key or cell.role in ('presiding', 'conducting'))) then
      raise invalid_parameter_value using message = 'This batch includes an unsupported assignment.';
    end if;

    if cell.role in ('spiritual_thought', 'handbook_training') then
      perform 1 from public.meeting_element_notes
        where meeting_id = cell.meeting_id and element_key = cell.role and person_id is not null for update;
      if found then overwritten := overwritten + 1; end if;
      insert into public.meeting_element_notes(meeting_id, element_key, person_id)
        values(cell.meeting_id, cell.role, cell.person_id)
        on conflict (meeting_id, element_key) do update set person_id = excluded.person_id;
    elsif p_type = 'sacrament-meeting' then
      delete from public.sacrament_assignments where meeting_id = cell.meeting_id and role = cell.role;
      get diagnostics row_changed = row_count;
      if row_changed > 0 then overwritten := overwritten + 1; end if;
      insert into public.sacrament_assignments(meeting_id, role, assigned_to_id) values(cell.meeting_id, cell.role, cell.person_id);
    else
      delete from public.bishopric_assignments where meeting_id = cell.meeting_id and role = cell.role;
      get diagnostics row_changed = row_count;
      if row_changed > 0 then overwritten := overwritten + 1; end if;
      insert into public.bishopric_assignments(meeting_id, role, assigned_to_id) values(cell.meeting_id, cell.role, cell.person_id);
    end if;
  end loop;

  if p_rotation_id is not null then
    update public.rotations set next_index = p_next_index where id = p_rotation_id;
  end if;
  return overwritten;
end;
$$;

revoke all on function public.apply_rotation_batch(text, jsonb, uuid, integer) from public;
grant execute on function public.apply_rotation_batch(text, jsonb, uuid, integer) to authenticated;
