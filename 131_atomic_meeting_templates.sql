-- Keep independent announcement blocks when a meeting becomes a reusable template.
alter table public.meeting_templates add column instance integer not null default 1 check (instance > 0);
drop index if exists public.meeting_templates_type_format_element_key;
create unique index meeting_templates_type_format_element_instance_key
  on public.meeting_templates(meeting_type_id, coalesce(format_key, ''), element_id, instance);

create function public.edit_meeting_template(
  p_action text,
  p_meeting_id uuid default null,
  p_type_id uuid default null,
  p_format text default null,
  p_element_id uuid default null,
  p_row_id uuid default null,
  p_count integer default null,
  p_expected uuid[] default null,
  p_order uuid[] default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  type_id uuid;
  type_slug text;
  feature_prefix text;
  meeting_stage text;
  target_table regclass;
  scope_sql text;
  scope_id uuid;
  selected_format text;
  element public.meeting_elements%rowtype;
  current_order uuid[];
  affected integer;
begin
  if p_meeting_id is null then
    perform public.require_people_admin_feature('meeting_templates_admin');
    select id, slug into type_id, type_slug from public.meeting_types where id = p_type_id;
    target_table := 'public.meeting_templates'::regclass;
    scope_sql := 'meeting_type_id = $1 and format_key is not distinct from $2';
    scope_id := type_id;
    selected_format := p_format;
  else
    select meeting.meeting_type_id, mt.slug, meeting.stage into type_id, type_slug, meeting_stage
      from public.meetings as meeting join public.meeting_types as mt on mt.id = meeting.meeting_type_id
      where meeting.id = p_meeting_id for update of meeting;
    if not found or meeting_stage = 'archived' then
      raise invalid_parameter_value using message = 'This meeting can no longer be edited.';
    end if;
    feature_prefix := case type_slug
      when 'sacrament-meeting' then 'sacrament'
      when 'bishopric-meeting' then 'bishopric_meeting'
      when 'ward-council' then 'ward_council'
      when 'youth-council' then 'youth_council'
    end;
    if not exists (
      select 1 from public.people as person
      join public.callings as calling on calling.current_holder_id = person.id
      join public.calling_features as grant_row on grant_row.calling_id = calling.id
      where person.profile_id = auth.uid() and person.archived_at is null and calling.active
        and grant_row.feature_key in (feature_prefix || '_planning', feature_prefix || '_template')
    ) then
      raise insufficient_privilege using message = 'You can’t edit this meeting’s agenda.';
    end if;
    target_table := 'public.meeting_planned_elements'::regclass;
    scope_sql := 'meeting_id = $1';
    scope_id := p_meeting_id;
    if type_slug = 'sacrament-meeting' then
      select special_format into selected_format from public.sacrament_planning where meeting_id = p_meeting_id;
      selected_format := coalesce(selected_format, 'standard');
    end if;
  end if;

  if type_id is null then raise no_data_found using message = 'This meeting type is unavailable.'; end if;
  if type_slug = 'sacrament-meeting' then
    if selected_format is null or selected_format not in (
      'standard', 'testimony_meeting', 'stake_conference', 'general_conference', 'primary_program',
      'christmas_meeting', 'easter_meeting', 'missionary_speaker', 'stake_speakers', 'baby_blessing'
    ) then raise invalid_parameter_value using message = 'Choose a valid Sacrament Meeting format.'; end if;
  elsif selected_format is not null then
    raise invalid_parameter_value using message = 'This meeting type has one default template.';
  end if;

  if p_meeting_id is null or p_action = 'publish' then
    perform pg_advisory_xact_lock(hashtextextended('meeting-template:' || type_id::text || ':' || coalesce(selected_format, ''), 0));
  end if;

  if p_action = 'publish' and p_meeting_id is not null then
    delete from public.meeting_templates as template
      where template.meeting_type_id = type_id and template.format_key is not distinct from selected_format;
    insert into public.meeting_templates(meeting_type_id, format_key, element_id, sort_order, slot_count, instance)
      select type_id, selected_format, planned.element_id, planned.sort_order, planned.slot_count,
        row_number() over (partition by planned.element_id order by planned.sort_order, planned.id)
      from public.meeting_planned_elements as planned where planned.meeting_id = p_meeting_id;
    if type_slug = 'sacrament-meeting' then
      delete from public.sacrament_program_templates as template where template.format_key = selected_format;
      insert into public.sacrament_program_templates(format_key, item_key, sort_order)
        select selected_format, item_key, sort_order
        from public.sacrament_program_items where meeting_id = p_meeting_id;
    end if;
  elsif p_action = 'add' then
    select el.* into element from public.meeting_elements as el
      join public.meeting_element_types as applicable on applicable.element_id = el.id
      where el.id = p_element_id and applicable.meeting_type_id = type_id;
    if not found then
      raise invalid_parameter_value using message = 'This element is unavailable for this meeting type.';
    end if;
    if element.key <> 'announcements' then
      execute format('select count(*) from %s where %s and element_id = $3', target_table, scope_sql)
        into affected using scope_id, selected_format, p_element_id;
      if affected > 0 then return; end if;
    end if;

    if p_meeting_id is null then
      insert into public.meeting_templates(meeting_type_id, format_key, element_id, sort_order, slot_count, instance)
        select type_id, selected_format, p_element_id, coalesce(max(template.sort_order), 0) + 10,
          case when element.repeatable then 1 end,
          coalesce(max(template.instance) filter (where template.element_id = p_element_id), 0) + 1
        from public.meeting_templates as template where template.meeting_type_id = type_id
          and template.format_key is not distinct from selected_format;
    else
      insert into public.meeting_planned_elements(meeting_id, element_id, sort_order, slot_count)
        select scope_id, p_element_id, coalesce(max(sort_order), 0) + 10, case when element.repeatable then 1 end
        from public.meeting_planned_elements where meeting_id = scope_id;
    end if;
  elsif p_action = 'remove' then
    execute format('delete from %s where %s and id = $3', target_table, scope_sql)
      using scope_id, selected_format, p_row_id;
    get diagnostics affected = row_count;
    if affected = 0 then raise no_data_found using message = 'This element is no longer on the agenda.'; end if;
  elsif p_action = 'slots' then
    execute format('select element.* from %s as item join public.meeting_elements as element on item.element_id = element.id where %s and item.id = $3',
      target_table, scope_sql) into element using scope_id, selected_format, p_row_id;
    if element.id is null or not element.repeatable or p_count is null or p_count < 1 or p_count > coalesce(element.max_slots, 10) then
      raise invalid_parameter_value using message = 'This element does not support that slot count.';
    end if;
    execute format('update %s set slot_count = $4 where %s and id = $3', target_table, scope_sql)
      using scope_id, selected_format, p_row_id, p_count;
  elsif p_action = 'reorder' then
    execute format('select coalesce(array_agg(id order by sort_order, id), array[]::uuid[]) from %s where %s', target_table, scope_sql)
      into current_order using scope_id, selected_format;
    if current_order is not distinct from p_order then return; end if;
    if current_order is distinct from p_expected or p_order is null or
      array(select unnest(current_order) as id order by id) is distinct from array(select unnest(p_order) as id order by id)
    then
      raise serialization_failure using message = 'The agenda changed. Reload it before reordering.';
    end if;
    execute format('update %s set sort_order = requested.position * 10 from unnest($3) with ordinality as requested(id, position) where %s and %s.id = requested.id',
      target_table, scope_sql, target_table)
      using scope_id, selected_format, p_order;
  else
    raise invalid_parameter_value using message = 'Unknown agenda edit.';
  end if;
end;
$$;

revoke all on function public.edit_meeting_template(text, uuid, uuid, text, uuid, uuid, integer, uuid[], uuid[]) from public, anon;
grant execute on function public.edit_meeting_template(text, uuid, uuid, text, uuid, uuid, integer, uuid[], uuid[]) to authenticated;
