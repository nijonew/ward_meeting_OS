-- Apply before deploying the teaching program editor.
create or replace function public.edit_sacrament_program(
  p_meeting_id uuid,
  p_operation text,
  p_item_key text default null,
  p_item_id uuid default null,
  p_expected_order uuid[] default null,
  p_new_order uuid[] default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_key text;
  v_order uuid[];
  v_next_position integer;
begin
  if not exists (
    select 1
    from public.people as person
    join public.callings as calling on calling.current_holder_id = person.id
    join public.calling_features as grant_row on grant_row.calling_id = calling.id
    where person.profile_id = auth.uid()
      and calling.active
      and grant_row.feature_key = 'sacrament_planning'
  ) then
    raise insufficient_privilege using message = 'You can’t edit this teaching program.';
  end if;

  -- Every structural edit locks the same parent row until the transaction completes.
  perform 1
    from public.meetings as meeting
    join public.meeting_types as meeting_type on meeting_type.id = meeting.meeting_type_id
    where meeting.id = p_meeting_id and meeting_type.slug = 'sacrament-meeting' and meeting.stage <> 'archived'
    for update of meeting;
  if not found then
    raise insufficient_privilege using message = 'This teaching program is unavailable for editing.';
  end if;

  case p_operation
    when 'append' then
      if p_item_key is null or p_item_key !~ '^(speaker_[1-9]|youth_speaker_[1-9]|musical_number_[1-9]|intermediate_hymn|testimony|primary_program)$' then
        raise invalid_parameter_value using message = 'Choose a valid program item.';
      end if;
      v_key := p_item_key;
      if v_key = 'intermediate_hymn' then
        select 'intermediate_hymn_' ||
          (coalesce(max(substring(item_key from '^intermediate_hymn_([0-9]+)$')::integer), 0) + 1)
          into v_key
          from public.sacrament_program_items
          where meeting_id = p_meeting_id and item_key ~ '^intermediate_hymn_[0-9]+$';
      end if;

      select coalesce(max(sort_order), 0) + 10 into v_next_position
        from public.sacrament_program_items where meeting_id = p_meeting_id;
      insert into public.sacrament_program_items (meeting_id, item_key, sort_order)
        values (p_meeting_id, v_key, v_next_position);

    when 'remove' then
      delete from public.sacrament_program_items
        where meeting_id = p_meeting_id and id = p_item_id
        returning item_key into v_key;
      if not found then
        raise no_data_found using message = 'This item is no longer on the teaching program.';
      end if;
      if v_key ~ '^speaker_[1-9]$' then
        delete from public.sacrament_speakers_adults where meeting_id = p_meeting_id and slot = v_key;
      elsif v_key ~ '^youth_speaker_[1-9]$' then
        delete from public.sacrament_speakers_youth where meeting_id = p_meeting_id and slot = v_key;
      elsif v_key ~ '^(musical_number_[1-9]|intermediate_hymn(_[0-9]+)?)$' then
        delete from public.sacrament_music where meeting_id = p_meeting_id and slot = v_key;
      end if;

    when 'reorder' then
      select coalesce(array_agg(id order by sort_order, id), '{}'::uuid[])
        into v_order from public.sacrament_program_items where meeting_id = p_meeting_id;
      if p_expected_order is distinct from v_order then
        raise serialization_failure using message = 'The teaching program changed. Reload it before moving items.';
      end if;
      if p_new_order is null or cardinality(p_new_order) <> cardinality(v_order)
        or not (p_new_order @> v_order and v_order @> p_new_order) then
        raise invalid_parameter_value using message = 'The new order must contain each current item once.';
      end if;

      update public.sacrament_program_items as item
        set sort_order = (new_item.position - 1) * 10
        from unnest(p_new_order) with ordinality as new_item(id, position)
        where item.meeting_id = p_meeting_id and item.id = new_item.id;

    else
      raise invalid_parameter_value using message = 'Unknown teaching program operation.';
  end case;
end;
$$;

revoke all on function public.edit_sacrament_program(uuid, text, text, uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.edit_sacrament_program(uuid, text, text, uuid, uuid[], uuid[]) to authenticated;
