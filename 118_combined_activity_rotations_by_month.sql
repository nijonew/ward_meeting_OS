-- 118_combined_activity_rotations_by_month.sql
--
-- Rebuilds the three Combined Activity rotations (Combined YM,
-- Combined YM/YW, Combined YW -- youth_activity_rotations/
-- youth_activity_rotation_members, migration 032) as a literal
-- 12-month-per-rotation table, keyed by month-of-year alone (1-12,
-- no year component) -- amended in place, not migration 119, since
-- this file was never confirmed run under either of its two earlier
-- designs.
--
-- First draft (same day): an advancing `next_index` pointer
-- (migration 032's original design) was replaced with a cyclic
-- "ordered list + one anchor month" (same idea as Building Assignment,
-- migration 117) -- the user's own request at the time: "can we make
-- the rotations for combined activities a by-month type of thing? so
-- the drag order is good, but we should assign them by month."
--
-- **Superseded the same day, once the user actually explained what
-- they meant**: "I haven't had a chance to look at the changes yet
-- but don't think I explained well. I want to plan rotations month by
-- month for a full year and then have it continue each year on that
-- rotation unless changed." A cyclic list (however it's anchored) can
-- only draw evenly through whatever's in it -- it can't express an
-- irregular plan (the same class assigned twice in a year, or skipped
-- some months but not others), and isn't actually "planned month by
-- month" so much as computed FROM a month. What's wanted is a real,
-- independently-editable row for each of the 12 named calendar
-- months. Confirmed directly via AskUserQuestion before building:
-- "Yes, a literal 12-month table... each independently set to a
-- group via a dropdown."
--
-- Final design: `youth_activity_rotation_months`, one real row per
-- (rotation, month_of_year). No year column at all -- "continue each
-- year on that rotation unless changed" falls out for free, since
-- January always means January regardless of which year it actually
-- is; nothing needs copying forward each new year. "Unless changed"
-- is just editing a row directly on
-- /youth-activities/manage/rotations.
--
-- `youth_activity_rotation_members` (the drag-reorder list from the
-- very first design) and `anchor_month`/`next_index` (from either of
-- the two abandoned designs) are all dropped outright, not left inert
-- -- confirmed via grep that nothing but this one feature's own code
-- ever referenced any of them, and the matching application code
-- change ships in this same commit (no staggered-deploy risk, unlike
-- the migration-058 incident this file's own history warns about).
--
-- **If real membership data was already entered into
-- `youth_activity_rotation_members` (migration 116 was confirmed run
-- separately), it is lost by this drop** -- there was no way to carry
-- an ordered candidate list forward into 12 independent month slots
-- that wouldn't just be a guess. Re-enter the real plan directly on
-- /youth-activities/manage/rotations once this runs.
--
-- Idempotent regardless of which of this file's two earlier versions
-- (if either) already ran -- every step uses IF EXISTS/IF NOT EXISTS,
-- so it converges to the same end state either way.

alter table youth_activity_rotations drop column if exists anchor_month;
alter table youth_activity_rotations drop column if exists next_index;

drop table if exists youth_activity_rotation_members;

create table if not exists youth_activity_rotation_months (
  id uuid primary key default gen_random_uuid(),
  rotation_id uuid not null references youth_activity_rotations(id) on delete cascade,
  month_of_year integer not null check (month_of_year between 1 and 12),
  group_name text,
  unique (rotation_id, month_of_year)
);

alter table youth_activity_rotation_months enable row level security;

drop policy if exists "authenticated read youth_activity_rotation_months" on youth_activity_rotation_months;
create policy "authenticated read youth_activity_rotation_months"
  on youth_activity_rotation_months for select
  to authenticated
  using (true);

drop policy if exists "authenticated write youth_activity_rotation_months" on youth_activity_rotation_months;
create policy "authenticated write youth_activity_rotation_months"
  on youth_activity_rotation_months for all
  to authenticated
  using (true)
  with check (true);

-- Seed all 12 real rows (blank group_name) for each of the three
-- rotations, so the editing page always has 12 real rows to show --
-- never silently missing a month just because nothing's been chosen
-- for it yet.
insert into youth_activity_rotation_months (rotation_id, month_of_year)
select r.id, m.month
from youth_activity_rotations r
cross join (select generate_series(1, 12) as month) m
where r.key in ('combined_ym', 'combined_ym_yw', 'combined_yw')
  and not exists (
    select 1 from youth_activity_rotation_months existing
    where existing.rotation_id = r.id and existing.month_of_year = m.month
  );
