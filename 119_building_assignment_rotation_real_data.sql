-- 119_building_assignment_rotation_real_data.sql
--
-- Corrects the Building Assignment rotation (migration 117) -- the
-- user's own correction, 2026-12-06, right after the feature first
-- shipped: "The building rotation is not by group. It is an
-- assignment for ward members for care of the building that is
-- shared with other wards who also use the building. There are
-- three assignments that rotate in this order: Building Security,
-- Building Cleaning, Snow Removal. December 2026 is snow removal for
-- the heritage Ward so January will be Building Security."
--
-- Migration 117 had modeled this as an open-ended rotation of ward
-- ORGANIZATIONS/groups (the same shape as Combined Activity
-- rotations) -- wrong on two counts: it isn't ward organizations at
-- all (no group is "in charge"; it's the whole ward, once, for one
-- of three fixed duty types), and it isn't open-ended (there are
-- exactly three, in a fixed, given order, shared with other wards
-- using the same building).
--
-- 1. Renames `building_assignment_rotation_members.group_name` to
--    `assignment_name` -- same reasoning as migration 100's
--    teacher_name rename (Postgres has no `rename column if exists`,
--    so this is wrapped in a DO block to stay idempotent on a
--    second run).
-- 2. Replaces whatever rows exist with the real, fixed three, in the
--    user's own given order (sort_order 0/10/20) -- there's no
--    scenario where this table already held these exact three names
--    by coincidence, so a plain delete-then-insert is safe.
-- 3. Sets Anchor Month so the user's own given fact resolves
--    correctly: with "Building Security" at sort_order 0, anchoring
--    to October 2026 means November 2026 = Building Cleaning,
--    December 2026 = Snow Removal (matching "December 2026 is snow
--    removal"), and January 2027 = Building Security again
--    (matching "January will be Building Security") -- the 3-month
--    cycle then repeats indefinitely from there, same resolution
--    math as before (lib/data/building-assignment.ts), unchanged.
--
-- Idempotent: safe to re-run.

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_name = 'building_assignment_rotation_members' and column_name = 'group_name'
  ) then
    alter table building_assignment_rotation_members rename column group_name to assignment_name;
  end if;
end $$;

delete from building_assignment_rotation_members;

insert into building_assignment_rotation_members (assignment_name, sort_order) values
  ('Building Security', 0),
  ('Building Cleaning', 10),
  ('Snow Removal', 20);

update building_assignment_rotation set anchor_month = date '2026-10-01';
