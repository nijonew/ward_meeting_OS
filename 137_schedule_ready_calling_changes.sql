create function public.place_ready_calling_changes()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target_id uuid;
  item_id uuid;
  added integer := 0;
  plan public.calling_planning%rowtype;
  entry record;
begin
  select meeting.id into target_id from public.meetings as meeting
    join public.meeting_types as type on type.id = meeting.meeting_type_id
    where type.slug = 'sacrament-meeting' and meeting.stage <> 'archived' and not meeting.cancelled
      and meeting.date >= (now() at time zone 'America/Denver')::date
    order by meeting.date, meeting.id limit 1 for update of meeting;
  if not found then return 0; end if;

  for plan in
    select * from public.calling_planning
    where calling_status = 'to_announce' or release_status = 'to_announce'
    order by id for update
  loop
    for entry in
      select eligible.kind, eligible.person_id
      from (values
        ('new_calling', case when plan.calling_status = 'to_announce' and cardinality(plan.candidate_person_ids) = 1
          then plan.candidate_person_ids[1] end),
        ('release', case when plan.release_status = 'to_announce' then plan.release_person_id end)
      ) as eligible(kind, person_id)
      join public.people as person on person.id = eligible.person_id and person.archived_at is null and person.active
      where not exists (
        select 1 from public.sacrament_rabnm
        where meeting_id = target_id and calling_planning_id = plan.id and type = eligible.kind
      ) and not exists (
        select 1 from public.calling_planning_meeting_exclusions
        where meeting_id = target_id and calling_planning_id = plan.id and side = eligible.kind
      )
    loop
      insert into public.sacrament_rabnm(meeting_id, type, calling_id, calling_planning_id, sort_order)
        select target_id, entry.kind, plan.calling_id, plan.id, coalesce(max(sort_order), 0) + 10
        from public.sacrament_rabnm where meeting_id = target_id and type = entry.kind
        returning id into item_id;
      insert into public.sacrament_rabnm_people(rabnm_id, person_id) values (item_id, entry.person_id);
      update public.calling_planning set announced_meeting_id = target_id, updated_at = now() where id = plan.id;
      added := added + 1;
    end loop;
  end loop;
  return added;
end;
$$;

revoke all on function public.place_ready_calling_changes() from public, anon, authenticated;
grant execute on function public.place_ready_calling_changes() to service_role;
