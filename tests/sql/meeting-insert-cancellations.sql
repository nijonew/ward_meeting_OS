\set ON_ERROR_STOP on
begin;
create role authenticated;
create role service_role bypassrls;
create table public.meeting_types (id uuid primary key, slug text not null);
create table public.meetings (
  meeting_type_id uuid not null references public.meeting_types(id),
  date date not null,
  cancelled boolean not null default false,
  cancellation_note text,
  unique (meeting_type_id, date)
);
\ir ../../039_meeting_cancellations.sql
\ir ../../146_apply_meeting_cancellations_on_insert.sql
grant select on public.meeting_types, public.meeting_cancellations to authenticated;
grant insert, select on public.meetings to authenticated;
grant select on public.meeting_types, public.meeting_cancellations to service_role;
grant insert, select on public.meetings to service_role;

insert into public.meeting_types values
  ('10000000-0000-0000-0000-000000000001', 'ward-council'),
  ('10000000-0000-0000-0000-000000000002', 'bishopric-meeting');
insert into public.meeting_cancellations (id, start_date, end_date, reason, meeting_type_slugs) values
  ('20000000-0000-0000-0000-000000000001', '2030-12-01', '2030-12-03', 'Earlier window', array['ward-council']),
  ('20000000-0000-0000-0000-000000000002', '2030-12-02', '2030-12-03', 'Conference', array['ward-council']),
  ('20000000-0000-0000-0000-000000000003', '2030-12-02', '2030-12-03', 'Lower priority', array['ward-council']),
  ('20000000-0000-0000-0000-000000000004', '2030-12-04', '2030-12-04', 'Bishopric window', array['bishopric-meeting']);

set role authenticated;
do $test$
declare
  ward_council constant uuid := '10000000-0000-0000-0000-000000000001';
  bishopric constant uuid := '10000000-0000-0000-0000-000000000002';
begin
  insert into public.meetings (meeting_type_id, date) values
    (ward_council, '2030-12-01'), (ward_council, '2030-12-03'), (ward_council, '2030-12-04'), (bishopric, '2030-12-02')
  on conflict (meeting_type_id, date) do nothing;
  insert into public.meetings (meeting_type_id, date, cancelled, cancellation_note)
  values (ward_council, '2030-12-02', true, 'Manual cancellation');

  insert into public.meetings (meeting_type_id, date) values (ward_council, '2030-12-02')
  on conflict (meeting_type_id, date) do nothing;
  if found then
    raise exception 'A generation retry inserted an existing meeting';
  end if;

  if (select count(*) from public.meetings where cancelled and cancellation_note in ('Earlier window', 'Conference', 'Manual cancellation')) <> 3
    or not exists (select from public.meetings where date = '2030-12-01' and cancellation_note = 'Earlier window')
    or not exists (select from public.meetings where date = '2030-12-03' and cancellation_note = 'Conference')
    or not exists (select from public.meetings where date = '2030-12-02' and cancellation_note = 'Manual cancellation')
    or (select count(*) from public.meetings where not cancelled and cancellation_note is null) <> 2 then
    raise exception 'Inserted meetings did not respect cancellation scope, priority, or explicit reasons';
  end if;
end;
$test$;

reset role;
set role service_role;
do $test$
declare
  meeting_cancelled boolean;
  reason text;
begin
  insert into public.meetings (meeting_type_id, date) values ('10000000-0000-0000-0000-000000000002', '2030-12-04')
  returning cancelled, cancellation_note into meeting_cancelled, reason;
  if meeting_cancelled is distinct from true or reason is distinct from 'Bishopric window' then
    raise exception 'The maintenance job missed a saved cancellation window';
  end if;
  insert into public.meetings (meeting_type_id, date) values ('10000000-0000-0000-0000-000000000001', '2030-12-05')
  returning cancelled, cancellation_note into meeting_cancelled, reason;
  if meeting_cancelled is distinct from false or reason is not null then
    raise exception 'The maintenance job cancelled a meeting outside the saved windows';
  end if;
end;
$test$;
rollback;
