-- 121_youth_weekly_activity_types.sql
--
-- New YM/YW weekly activity type table -- the user's own request,
-- 2026-12-06: "can we add a YM and YW weekly activity type table.
-- This consists of listing weeks 1-5 for ym and for yw. Then the
-- options for YW are 'Class', 'Combined YW', 'Combined YM/YW', and
-- for YM it is 'Quorum', 'Combined YM', 'Combined YM/YW'. This is
-- used to determine which weeks of the month are which type of
-- activity and can inform the number of time per month a particular
-- activity needs to be in the rotation." Confirmed via
-- `AskUserQuestion`: this replaces the hardcoded week-of-month
-- pattern `generateCombinedYouthActivities` (lib/data/youth-activity-
-- schedule.ts) used to generate from directly -- editing a week's
-- type here changes what actually gets generated for that week going
-- forward.
--
-- Before this, YM and YW shared ONE hardcoded weekly pattern (1st
-- Wednesday = Combined YM, 2nd & 4th = Combined YW, 3rd = Combined
-- YM/YW, 5th = nothing) -- the whole ward followed one single
-- schedule with no way to tell "YM's own week 2" apart from "YW's own
-- week 2." This table makes the two genuinely independent: each of
-- weeks 1-5 gets its own real row per youth_group, so a week where
-- YM is combined doesn't have to mean anything in particular for YW
-- that same week (and vice versa) -- seeded here to reproduce exactly
-- today's real cadence, correctable afterward on
-- /youth-activities/manage/rotations.
--
-- `youth_group`/`activity_type` are plain text, app-validated only --
-- no CHECK constraint, same house rule as every other admin-facing
-- vocabulary column in this project (repeatedly burned by undocumented
-- ones blocking a later migration).
--
-- Idempotent: safe to re-run.

create table if not exists youth_weekly_activity_types (
  id uuid primary key default gen_random_uuid(),
  youth_group text not null,
  week_number integer not null,
  activity_type text not null,
  unique (youth_group, week_number)
);

alter table youth_weekly_activity_types enable row level security;

drop policy if exists "authenticated read youth_weekly_activity_types" on youth_weekly_activity_types;
create policy "authenticated read youth_weekly_activity_types"
  on youth_weekly_activity_types for select
  to authenticated
  using (true);

drop policy if exists "authenticated write youth_weekly_activity_types" on youth_weekly_activity_types;
create policy "authenticated write youth_weekly_activity_types"
  on youth_weekly_activity_types for all
  to authenticated
  using (true)
  with check (true);

-- Seed with today's real cadence (see lib/data/youth-activity-schedule.ts's
-- own, now-removed NTH_WEDNESDAY_TO_ROTATION): YM is combined on the
-- 1st Wednesday, YW is combined on the 2nd and 4th, both together on
-- the 3rd, and the 5th (when a month has one) defaults to each
-- group's own ordinary individual week -- a real, named default, not
-- "nothing generated" as it was before, since the new options list
-- has no blank/none choice. Correct on /youth-activities/manage/rotations
-- if a 5th-Wednesday default should be something else.
insert into youth_weekly_activity_types (youth_group, week_number, activity_type) values
  ('YM', 1, 'combined_ym'),
  ('YM', 2, 'quorum'),
  ('YM', 3, 'combined_ym_yw'),
  ('YM', 4, 'quorum'),
  ('YM', 5, 'quorum'),
  ('YW', 1, 'class'),
  ('YW', 2, 'combined_yw'),
  ('YW', 3, 'combined_ym_yw'),
  ('YW', 4, 'combined_yw'),
  ('YW', 5, 'class')
on conflict (youth_group, week_number) do nothing;
