-- 118_combined_activity_rotations_by_month.sql
--
-- Converts the three Combined Activity rotations (Combined YM,
-- Combined YM/YW, Combined YW -- youth_activity_rotations/
-- youth_activity_rotation_members, migration 032) from an advancing
-- `next_index` pointer to the same by-month resolution just built for
-- Building Assignment (migration 117) -- the user's own request:
-- "can we make the rotations for combined activities a by-month type
-- of thing? so the drag order is good, but we should assign them by
-- month. Then the combined activities pages can read that in when a
-- new one is created. but those pages will also have write ability
-- to overwrite which group will be in charge of a specific activity.
-- The activity page will have priority, but the rotation page will
-- write the new activities first."
--
-- The drag-reorder membership list itself (youth_activity_rotation_members)
-- is completely untouched -- only how a rotation's "who's assigned"
-- is computed changes. "The activity page will have priority" and
-- "the rotation page will write the new activities first" already
-- describe this engine's existing, unchanged behavior: each
-- rotation's resolved value is only ever written onto a youth_activities
-- row at the moment it's CREATED (generateCombinedYouthActivities,
-- lib/data/youth-activity-schedule.ts) -- an already-existing
-- activity's own `planning_group` is never re-touched by the
-- rotation again, so a manual override made directly on that
-- activity's own Combined Activities page always wins. What changes
-- here is purely HOW the value handed to a brand-new activity gets
-- computed.
--
-- Same reasoning as 117: a stored, advancing `next_index` needs a
-- real "occurrence generated" event to move forward on -- fine when
-- every occurrence maps 1:1 to one rotation turn, but Combined YW
-- occurs TWICE a month (2nd & 4th Wednesday), so the old model could
-- (and did) advance between those two Wednesdays within the same
-- month -- the exact opposite of "assign by month." A fixed
-- `anchor_month` (the real calendar month the lowest-sort_order
-- member is assigned to) plus plain modulo month-counting
-- (lib/data/month-rotation.ts, shared with Building Assignment)
-- resolves every candidate date in a given month to the SAME member,
-- needs no cron/sweep to advance, and stays correct for any month,
-- past or future.
--
-- `next_index` is dropped outright, not left inert -- confirmed by
-- grep that `generateCombinedYouthActivities` and
-- `getYouthActivityRotations` were its only two readers/writers
-- anywhere in the app, and both ship in this same deploy no longer
-- referencing it at all (unlike the migration-058 deploy-ordering
-- incident this file's own history warns about, there's no staggered
-- rollout here -- the matching code change lands in the same commit).
--
-- **Resets each rotation's own starting point** -- there is no way to
-- reconstruct "which real month `next_index`'s old position actually
-- corresponded to" (it never tracked months at all, and Combined
-- YW's own twice-a-month cadence means the two concepts were never
-- equivalent to begin with). All three anchor to the current month on
-- migration; correct each one's Anchor Month on
-- /youth-activities/manage/rotations afterward to match whichever
-- class is actually due this month in practice.
--
-- Idempotent: safe to re-run.

alter table youth_activity_rotations add column if not exists anchor_month date;

update youth_activity_rotations
set anchor_month = date_trunc('month', now())::date
where anchor_month is null;

alter table youth_activity_rotations alter column anchor_month set not null;

alter table youth_activity_rotations drop column if exists next_index;
