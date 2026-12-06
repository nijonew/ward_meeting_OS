-- Apply before deploying the youth activity editors.
create or replace function public.save_youth_activity_batch(p_operations jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  operation jsonb;
  kind text;
  patch jsonb;
  source public.youth_activities%rowtype;
  fields public.youth_activities%rowtype;
  target_group text;
  target_id uuid;
  source_id uuid;
  ym text[] := array['Deacons', 'Teachers', 'Priests'];
  yw text[] := array['Gatherers of Light', 'Messengers of Hope', 'Builders of Faith'];
  combined text[] := array['Combined YM', 'Combined YW', 'Combined YM/YW'];
  targets text[];
begin
  if not exists (
    select 1 from public.people as person
    join public.callings as calling on calling.current_holder_id = person.id
    join public.calling_features as feature on feature.calling_id = calling.id
    where person.profile_id = auth.uid() and calling.active and feature.feature_key = 'youth_activity_planning'
  ) then
    raise insufficient_privilege using message = 'You can’t manage youth activities.';
  end if;
  if jsonb_typeof(p_operations) is distinct from 'array' or jsonb_array_length(p_operations) > 150 then
    raise invalid_parameter_value using message = 'Choose up to 150 activities.';
  end if;

  -- All editor operations share a lock. A failed copy rolls back its source and every class copy.
  perform pg_advisory_xact_lock(hashtextextended('wardos.youth_activities.edit', 0));
  for operation in select value from jsonb_array_elements(p_operations) loop
    kind := operation ->> 'action';
    patch := coalesce(operation -> 'patch', '{}'::jsonb);
    fields := jsonb_populate_record(null::public.youth_activities, patch);
    source_id := (operation ->> 'id')::uuid;

    if kind = 'class-save' then
      target_group := operation ->> 'class';
      if target_group is null or not (target_group = any(ym || yw)) or fields.activity_date is null then
        raise invalid_parameter_value using message = 'Choose a valid class and date.';
      end if;
      select * into source from public.youth_activities
        where activity_date = fields.activity_date and group_name in (
          target_group, 'Combined YM/YW', case when target_group = any(ym) then 'Combined YM' else 'Combined YW' end
        )
        order by case when group_name = target_group then 0 when group_name = 'Combined YM/YW' then 1 else 2 end, id desc
        limit 1 for update;
      if source.id is distinct from source_id then
        raise serialization_failure using message = 'The activity source changed. Reload the class schedule before saving.';
      end if;
      if source_id is not null and operation ? 'expected' and (
        jsonb_build_object('title', coalesce(source.title, ''), 'location', coalesce(source.location, ''),
          'development_category', coalesce(source.development_category, ''), 'planning_group', coalesce(source.planning_group, ''),
          'confirmed', coalesce(source.confirmed, false)) is distinct from operation -> 'expected'
      ) then
        raise serialization_failure using message = 'The activity changed. Reload the class schedule before saving.';
      end if;
      if source_id is null then
        kind := 'add';
        fields.group_name := target_group;
        fields.activity_time := '19:00';
      else
        kind := 'edit';
      end if;
    elsif kind in ('edit', 'push', 'delete', 'class-delete') then
      select * into source from public.youth_activities where id = source_id for update;
      if not found then raise no_data_found using message = 'This activity is no longer available.'; end if;
    end if;

    if kind in ('delete', 'class-delete') then
      if kind = 'class-delete' and (source.group_name = any(combined) or source.group_name is distinct from operation ->> 'class') then
        raise invalid_parameter_value using message = 'Remove this activity from its own group.';
      end if;
      delete from public.youth_activities where id = source.id;
      continue;
    elsif kind = 'add' then
      if fields.group_name is null or not (fields.group_name = any(ym || yw || combined))
        or fields.activity_date is null or nullif(btrim(fields.title), '') is null then
        raise invalid_parameter_value using message = 'Enter a date, group, and title.';
      end if;
      insert into public.youth_activities (
        activity_date, activity_time, title, group_name, location, development_category, planning_group, youth_lead, advisor_lead, notes, confirmed, status
      ) values (
        fields.activity_date, fields.activity_time, fields.title, fields.group_name, fields.location, fields.development_category,
        fields.planning_group, fields.youth_lead, fields.advisor_lead, fields.notes, coalesce(fields.confirmed, false), 'published'
      ) returning * into source;
    elsif kind = 'edit' then
      if patch ? 'title' and nullif(btrim(fields.title), '') is null then
        raise invalid_parameter_value using message = 'Title cannot be blank.';
      end if;
      update public.youth_activities set
        activity_time = case when patch ? 'activity_time' then fields.activity_time else source.activity_time end,
        title = case when patch ? 'title' then fields.title else source.title end,
        location = case when patch ? 'location' then fields.location else source.location end,
        development_category = case when patch ? 'development_category' then fields.development_category else source.development_category end,
        planning_group = case when patch ? 'planning_group' then fields.planning_group else source.planning_group end,
        notes = case when patch ? 'notes' then fields.notes else source.notes end,
        confirmed = case when patch ? 'confirmed' then fields.confirmed else source.confirmed end
        where id = source.id returning * into source;
    elsif kind is distinct from 'push' then
      raise invalid_parameter_value using message = 'Unknown activity action.';
    end if;

    targets := case source.group_name
      when 'Combined YM/YW' then ym || yw
      when 'Combined YM' then ym
      when 'Combined YW' then yw
      else '{}'::text[]
    end;
    if kind = 'push' and cardinality(targets) = 0 then
      raise invalid_parameter_value using message = 'Choose a Combined activity.';
    end if;
    foreach target_group in array targets loop
      select id into target_id from public.youth_activities
        where activity_date = source.activity_date and group_name = target_group
        order by id desc limit 1 for update;
      if found then
        update public.youth_activities set activity_time = source.activity_time, title = source.title, location = source.location,
          development_category = source.development_category, youth_lead = source.youth_lead, advisor_lead = source.advisor_lead, notes = source.notes
          where id = target_id;
      else
        insert into public.youth_activities (
          activity_date, group_name, activity_time, title, location, development_category, youth_lead, advisor_lead, notes, status
        ) values (source.activity_date, target_group, source.activity_time, source.title, source.location,
          source.development_category, source.youth_lead, source.advisor_lead, source.notes, 'published');
      end if;
    end loop;
  end loop;
end;
$$;

revoke all on function public.save_youth_activity_batch(jsonb) from public;
grant execute on function public.save_youth_activity_batch(jsonb) to authenticated;
