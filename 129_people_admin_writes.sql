-- Put the authorization check next to the privileged duplicate-person functions.
alter function public.merge_people(uuid, uuid) rename to merge_people_unchecked;
alter function public.list_people_references(uuid) rename to list_people_references_unchecked;
revoke all on function public.merge_people_unchecked(uuid, uuid) from public, anon, authenticated;
revoke all on function public.list_people_references_unchecked(uuid) from public, anon, authenticated;

create function public.require_people_admin_feature(p_feature text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.people as person
    join public.callings as calling on calling.current_holder_id = person.id
    join public.calling_features as grant_row on grant_row.calling_id = calling.id
    where person.profile_id = auth.uid() and person.archived_at is null and calling.active
      and grant_row.feature_key = p_feature
  ) then
    raise insufficient_privilege using message = 'Your account cannot do this.';
  end if;
end;
$$;

create function public.list_people_references(target_id uuid)
returns table(table_name text, column_name text, row_count bigint)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_people_admin_feature('merge_people');
  return query select * from public.list_people_references_unchecked(target_id);
end;
$$;

create function public.merge_people(keep_id uuid, remove_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_people_admin_feature('merge_people');
  perform 1 from public.people where id in (keep_id, remove_id) order by id for update;
  perform public.merge_people_unchecked(keep_id, remove_id);
end;
$$;

create function public.verify_person_login(p_profile_id uuid, p_person_id uuid default null, p_name text default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  linked_person uuid;
  target_profile uuid;
  result_id uuid;
begin
  perform public.require_people_admin_feature('verify_logins');
  perform pg_advisory_xact_lock(hashtextextended('verify-person-login:' || p_profile_id::text, 0));
  select id into target_profile from public.profiles where id = p_profile_id;
  if target_profile is null then raise no_data_found using message = 'This login is no longer available.'; end if;
  select id into linked_person from public.people where profile_id = p_profile_id;
  if linked_person is not null then
    if linked_person = p_person_id then return linked_person; end if;
    raise invalid_parameter_value using message = 'This login is already linked to a person.';
  end if;

  if p_person_id is not null then
    update public.people set profile_id = p_profile_id
      where id = p_person_id and active and archived_at is null and profile_id is null
      returning id into result_id;
    if result_id is null then
      raise invalid_parameter_value using message = 'Choose an active person without a linked login.';
    end if;
  else
    if nullif(btrim(p_name), '') is null then
      raise invalid_parameter_value using message = 'Enter a name or choose an existing person.';
    end if;
    insert into public.people(name, profile_id, active, attendance_status)
      values(btrim(p_name), p_profile_id, true, 'attending') returning id into result_id;
  end if;
  return result_id;
end;
$$;

create function public.save_person_calling_changes(p_person_id uuid, p_changes jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  edit record;
  current_holder uuid;
  requested_holder uuid;
begin
  perform public.require_people_admin_feature('table_admin_callings');
  perform 1 from public.people where id = p_person_id and active and archived_at is null for update;
  if not found then raise no_data_found using message = 'Choose an active person.'; end if;

  for edit in
    select * from jsonb_to_recordset(p_changes)
      as changes(id uuid, expected_holder_id uuid, assign boolean) order by id
  loop
    if edit.assign is null or (not edit.assign and edit.expected_holder_id is distinct from p_person_id) then
      raise invalid_parameter_value using message = 'Invalid calling change.';
    end if;
    select current_holder_id into current_holder from public.callings where id = edit.id for update;
    if not found then raise no_data_found using message = 'A calling no longer exists.'; end if;
    requested_holder := case when edit.assign then p_person_id else null end;
    if current_holder is not distinct from requested_holder then continue; end if;
    if current_holder is distinct from edit.expected_holder_id then
      raise serialization_failure using message = 'A calling holder changed. Reload the list and review your selection.';
    end if;
    update public.callings set current_holder_id = requested_holder where id = edit.id;
  end loop;
end;
$$;

revoke all on function public.require_people_admin_feature(text), public.merge_people(uuid, uuid),
  public.list_people_references(uuid), public.verify_person_login(uuid, uuid, text),
  public.save_person_calling_changes(uuid, jsonb) from public, anon;
grant execute on function public.require_people_admin_feature(text), public.merge_people(uuid, uuid),
  public.list_people_references(uuid), public.verify_person_login(uuid, uuid, text),
  public.save_person_calling_changes(uuid, jsonb) to authenticated;
