-- Enforce calling grant administration at the database boundary.
create function public.can_administer_calling_features()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.people as person
    join public.callings as calling on calling.current_holder_id = person.id
    join public.calling_features as grant_row on grant_row.calling_id = calling.id
    where person.profile_id = auth.uid() and person.archived_at is null
      and calling.active and grant_row.feature_key = 'table_admin_callings'
  );
$$;

revoke all on function public.can_administer_calling_features() from public, anon;
grant execute on function public.can_administer_calling_features() to authenticated;

drop policy if exists "authenticated write calling_features" on public.calling_features;
create policy "calling administrators insert features" on public.calling_features for insert to authenticated
  with check ((select public.can_administer_calling_features()));
create policy "calling administrators update features" on public.calling_features for update to authenticated
  using ((select public.can_administer_calling_features()))
  with check ((select public.can_administer_calling_features()));
create policy "calling administrators delete features" on public.calling_features for delete to authenticated
  using ((select public.can_administer_calling_features()));

create index if not exists calling_features_feature_calling_idx on public.calling_features(feature_key, calling_id);

create function public.feature_available_in_checklist(p_key text)
returns boolean
language sql
immutable
strict
set search_path = ''
as $$
  select p_key not in (
    'sacrament_template', 'bishopric_meeting_template', 'ward_council_template', 'youth_council_template',
    'ward_event_planning', 'table_admin_ward_events', 'table_admin_admin_select_options',
    'table_admin_meeting_element_notes', 'table_admin_speaker_prayer_history_import', 'table_admin_youth_class_teachers'
  );
$$;

create function public.calling_feature_checklist_catalog()
returns table(key text, label text, category text, sort_order integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select feature.key, feature.label, feature.category, feature.sort_order
  from public.features as feature where public.feature_available_in_checklist(feature.key)
  order by feature.sort_order, feature.key;
$$;

revoke all on function public.calling_feature_checklist_catalog() from public, anon;
grant execute on function public.calling_feature_checklist_catalog() to authenticated;

create function public.save_calling_feature_changes(p_changes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_administer_calling_features() then
    raise insufficient_privilege using message = 'Your account cannot manage calling permissions.';
  end if;

  if p_changes is null or jsonb_typeof(p_changes) <> 'array' then
    raise invalid_parameter_value using message = 'Invalid calling permission changes.';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_changes) as change(calling_id uuid, feature_key text, enabled boolean)
    left join public.features as feature on feature.key = change.feature_key
    left join public.callings as calling on calling.id = change.calling_id
    where calling.id is null or feature.key is null or change.enabled is null
      or not public.feature_available_in_checklist(feature.key)
  ) then
    raise invalid_parameter_value using message = 'A calling or feature is no longer available in this editor.';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_changes) as change(calling_id uuid, feature_key text)
    group by change.calling_id, change.feature_key having count(*) > 1
  ) then
    raise invalid_parameter_value using message = 'Each grant can only be changed once per save.';
  end if;

  -- Lock affected callings in a consistent order across both editor views.
  perform 1 from public.callings
    where id in (select calling_id from jsonb_to_recordset(p_changes) as change(calling_id uuid))
    order by id for update;

  insert into public.calling_features(calling_id, feature_key)
    select change.calling_id, change.feature_key
    from jsonb_to_recordset(p_changes) as change(calling_id uuid, feature_key text, enabled boolean)
    where change.enabled
    on conflict (calling_id, feature_key) do nothing;

  delete from public.calling_features as grant_row
    using jsonb_to_recordset(p_changes) as change(calling_id uuid, feature_key text, enabled boolean)
    where not change.enabled and grant_row.calling_id = change.calling_id and grant_row.feature_key = change.feature_key;
end;
$$;

revoke all on function public.save_calling_feature_changes(jsonb) from public, anon;
grant execute on function public.save_calling_feature_changes(jsonb) to authenticated;
