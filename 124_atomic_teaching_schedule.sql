-- Apply before deploying the Start teaching planning grids.
create or replace function public.save_teaching_schedule(p_class text, p_changes jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  grant_key text;
  change_row jsonb;
  expected jsonb;
  next_value jsonb;
  sunday date;
  current_row public.teaching_assignments%rowtype;
  actual jsonb;
  affected integer;
begin
  grant_key := case p_class
    when 'Deacons' then 'teaching_schedule_deacons'
    when 'Teachers' then 'teaching_schedule_teachers'
    when 'Priests' then 'teaching_schedule_priests'
    when 'Gatherers of Light' then 'teaching_schedule_gatherers_of_light'
    when 'Messengers of Hope' then 'teaching_schedule_messengers_of_hope'
    when 'Builders of Faith' then 'teaching_schedule_builders_of_faith'
    when 'Elders Quorum' then 'teaching_schedule_elders_quorum'
    when 'Relief Society' then 'teaching_schedule_relief_society'
  end;

  if grant_key is null or not exists (
    select 1 from public.people as person where person.profile_id = auth.uid()
    and (
      exists (select 1 from public.callings as calling
        join public.calling_features as grant_row on grant_row.calling_id = calling.id
        where calling.current_holder_id = person.id and calling.active and grant_row.feature_key = grant_key)
      or exists (select 1 from public.youth_class_teachers as teacher
        where teacher.person_id = person.id and teacher.class_name = p_class)
    )
  ) then
    raise insufficient_privilege using message = 'You can’t edit that class.';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 120 then
    raise invalid_parameter_value using message = 'Choose up to 120 Sundays.';
  end if;

  for change_row in select value from jsonb_array_elements(p_changes) order by value ->> 'date' loop
    sunday := (change_row ->> 'date')::date;
    if sunday is null or extract(dow from sunday) <> 0 then
      raise invalid_parameter_value using message = 'Choose a Sunday.';
    end if;
    expected := nullif(change_row -> 'expected', 'null'::jsonb);
    next_value := nullif(change_row -> 'next', 'null'::jsonb);
    select * into current_row from public.teaching_assignments
      where class_name = p_class and class_date = sunday for update;
    actual := case when found then jsonb_build_object(
      'teacher_name', nullif(current_row.teacher_name, ''), 'topic', nullif(current_row.topic, ''),
      'cancelled', coalesce(current_row.cancelled, false), 'cancellation_note', nullif(current_row.cancellation_note, ''),
      'notes', nullif(current_row.notes, '')
    ) end;
    if actual is distinct from expected then
      raise serialization_failure using message = 'A teaching assignment changed. Reload the schedule before saving.';
    end if;

    if next_value is null then
      delete from public.teaching_assignments where class_name = p_class and class_date = sunday;
    elsif expected is null then
      insert into public.teaching_assignments (class_name, class_date, teacher_name, topic, cancelled, cancellation_note, notes)
        values (p_class, sunday, next_value ->> 'teacher_name', next_value ->> 'topic',
          coalesce((next_value ->> 'cancelled')::boolean, false), next_value ->> 'cancellation_note', next_value ->> 'notes')
        on conflict (class_date, class_name) do nothing;
      get diagnostics affected = row_count;
      if affected = 0 then
        raise serialization_failure using message = 'A teaching assignment changed. Reload the schedule before saving.';
      end if;
    else
      update public.teaching_assignments set
        teacher_name = next_value ->> 'teacher_name', topic = next_value ->> 'topic',
        cancelled = coalesce((next_value ->> 'cancelled')::boolean, false),
        cancellation_note = next_value ->> 'cancellation_note', notes = next_value ->> 'notes', updated_at = now()
        where class_name = p_class and class_date = sunday;
    end if;
  end loop;
end;
$$;

revoke all on function public.save_teaching_schedule(text, jsonb) from public;
grant execute on function public.save_teaching_schedule(text, jsonb) to authenticated;
