-- Apply before deploying Ward Events generation.
create or replace function public.generate_ward_event_rows(p_candidates jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  inserted integer;
begin
  if not exists (
    select 1 from public.people as person
    join public.callings as calling on calling.current_holder_id = person.id
    join public.calling_features as feature on feature.calling_id = calling.id
    where person.profile_id = auth.uid() and calling.active and feature.feature_key = 'ward_event_planning'
  ) then
    raise insufficient_privilege using message = 'You can’t generate ward events.';
  end if;

  -- Serializes generators without imposing uniqueness on manually entered events.
  perform pg_advisory_xact_lock(hashtextextended('wardos.ward_events.generate', 0));
  with candidates as (
    select distinct on (event_date, title) event_date, title, event_time, location
    from jsonb_to_recordset(p_candidates) as candidate(event_date date, title text, event_time time, location text)
    where event_date is not null and nullif(btrim(title), '') is not null
    order by event_date, title, event_time nulls last, location nulls last
  )
  insert into public.ward_events (event_date, title, event_time, location, status)
    select candidate.event_date, candidate.title, candidate.event_time, candidate.location, 'published'
    from candidates as candidate
    where not exists (
      select 1 from public.ward_events as existing where existing.event_date = candidate.event_date and existing.title = candidate.title
    );
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;

revoke all on function public.generate_ward_event_rows(jsonb) from public;
grant execute on function public.generate_ward_event_rows(jsonb) to authenticated;
