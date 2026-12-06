create function public.insert_missing_youth_activities(p_rows jsonb)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare
  inserted integer;
begin
  if current_user <> 'service_role' then
    perform public.require_people_admin_feature('youth_activity_planning');
  end if;
  lock table public.youth_activities in share row exclusive mode;
  insert into public.youth_activities(activity_date, activity_time, title, group_name, planning_group, status, confirmed, cancelled, cancellation_note)
  select item.activity_date, item.activity_time, item.title, item.group_name, item.planning_group, item.status,
    coalesce(item.confirmed, false), coalesce(item.cancelled, false), item.cancellation_note
  from (
    select distinct on (entry.activity_date, entry.group_name) entry.*,
      array(select jsonb_array_elements_text(request.row -> 'covered_by')) as covered_by
    from jsonb_array_elements(p_rows) as request(row)
    cross join lateral jsonb_populate_record(null::public.youth_activities, request.row) as entry
    order by entry.activity_date, entry.group_name, entry.title
  ) as item
  where not exists (
    select 1 from public.youth_activities as existing where existing.activity_date = item.activity_date
      and (existing.group_name = item.group_name or existing.group_name = any(item.covered_by))
  );
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;

revoke all on function public.insert_missing_youth_activities(jsonb) from public, anon;
grant execute on function public.insert_missing_youth_activities(jsonb) to authenticated, service_role;
