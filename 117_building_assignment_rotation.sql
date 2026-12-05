-- 117_building_assignment_rotation.sql
--
-- New Building Assignment rotation, plus a "Building Assignment
-- Reminder" agenda element surfacing it in all three non-Sacrament
-- meeting types -- the user's own request, 2026-12-05: "please also
-- add a building assignment rotation to the admin page. The data in
-- this rotation table will end up being called into meetings in a new
-- reminders meeting element available in all non-sacrament meetings
-- of what assignment is for this month and what assignment is for
-- next month."
--
-- "On the admin page" is taken literally -- two plain Table Admin
-- tables, not a bespoke page (unlike the Combined Activity Rotations
-- page built minutes earlier for a genuinely different rotation
-- engine -- see that one's own migration 116 for why these two stay
-- separate). This is the "BLDG Assignment" column this file's own
-- migration-073 history already flagged as having "no existing table
-- in this schema... would need a genuinely new table."
--
-- Two tables, same singleton-settings + ordered-list split as
-- `ward_settings` + an ordinary list table:
--   - `building_assignment_rotation`: exactly one row, holding
--     `anchor_month` -- the calendar month the first member below
--     (lowest Sort Order) is assigned to. Every other month, past or
--     future, is computed live from this one anchor by counting whole
--     months away from it and cycling through the member list modulo
--     its own length -- deliberately NOT a stored/advanced pointer
--     (unlike `rotations`/`youth_activity_rotations`' own `next_index`,
--     which only ever advances when a real meeting/activity is
--     generated): there's no monthly "occurrence" of any kind to hang
--     an advance-trigger off of here, and a pure function of the
--     calendar needs no cron/sweep infrastructure at all to stay
--     correct.
--   - `building_assignment_rotation_members`: the ordered list of
--     organizations/groups, plain text (same reasoning as every other
--     admin-facing vocabulary column in this project -- no fixed list
--     exists in code to validate against, and one shouldn't be
--     invented here). `sort_order` is a plain editable number, same
--     precedent as `admin_select_options`/`callings` -- no drag-reorder
--     UI needed for a flat Table Admin grid.
--
-- Both share one feature, `table_admin_building_assignment_rotation`
-- -- the same "two related tables, one feature" precedent `callings`/
-- `calling_features` already established (table_admin_callings).
--
-- New `building_assignment_reminder` catalog element (resolution_kind
-- 'none', same as "Sacrament Administered"/"Recognize Music" -- a
-- computed cue with nothing stored per-meeting, since all its content
-- comes from the rotation above) seeded into Bishopric Meeting/Ward
-- Council/Youth Council's default templates and already-seeded
-- non-archived meetings of those three types, anchored right after
-- Closing Prayer -- the last real element in each of their templates
-- (migration 078), so no shifting of anything else is needed. Lands
-- inside the Closing section (splitIntoSections groups by adjacency to
-- the nearest preceding 'section' divider), reading as a last,
-- before-we-adjourn reminder.
--
-- Idempotent: safe to re-run.

-- 1. The rotation itself.
create table if not exists building_assignment_rotation (
  id uuid primary key default gen_random_uuid(),
  anchor_month date not null default date_trunc('month', now())::date
);

insert into building_assignment_rotation (anchor_month)
select date_trunc('month', now())::date
where not exists (select 1 from building_assignment_rotation);

create table if not exists building_assignment_rotation_members (
  id uuid primary key default gen_random_uuid(),
  group_name text not null,
  sort_order integer not null default 0,
  created_at timestamp with time zone not null default now()
);

alter table building_assignment_rotation enable row level security;
alter table building_assignment_rotation_members enable row level security;

drop policy if exists "authenticated read building_assignment_rotation" on building_assignment_rotation;
create policy "authenticated read building_assignment_rotation"
  on building_assignment_rotation for select
  to authenticated
  using (true);

drop policy if exists "authenticated write building_assignment_rotation" on building_assignment_rotation;
create policy "authenticated write building_assignment_rotation"
  on building_assignment_rotation for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "authenticated read building_assignment_rotation_members" on building_assignment_rotation_members;
create policy "authenticated read building_assignment_rotation_members"
  on building_assignment_rotation_members for select
  to authenticated
  using (true);

drop policy if exists "authenticated write building_assignment_rotation_members" on building_assignment_rotation_members;
create policy "authenticated write building_assignment_rotation_members"
  on building_assignment_rotation_members for all
  to authenticated
  using (true)
  with check (true);

-- 2. The new feature.
insert into features (key, label, category, sort_order) values
  ('table_admin_building_assignment_rotation', 'Building Assignment Rotation', 'Table Admin', 26)
on conflict (key) do nothing;

-- 3. New catalog element.
insert into meeting_elements (key, label, resolution_kind, repeatable, max_slots, sort_order)
select 'building_assignment_reminder', 'Building Assignment Reminder', 'none', false, null, 0
where not exists (select 1 from meeting_elements where key = 'building_assignment_reminder');

insert into meeting_element_types (meeting_type_id, element_id)
select mt.id, me.id
from meeting_types mt
join meeting_elements me on me.key = 'building_assignment_reminder'
where mt.slug in ('bishopric-meeting', 'ward-council', 'youth-council')
  and not exists (
    select 1 from meeting_element_types met
    where met.meeting_type_id = mt.id and met.element_id = me.id
  );

-- 4. Seed into each type's default template, right after Closing
--    Prayer (format_key is always null for these three types).
insert into meeting_templates (meeting_type_id, format_key, element_id, sort_order, slot_count)
select mt.meeting_type_id, mt.format_key, bar.id, mt.sort_order + 1, null
from meeting_templates mt
join meeting_elements me on me.id = mt.element_id and me.key = 'closing_prayer'
cross join (select id from meeting_elements where key = 'building_assignment_reminder') bar
where mt.meeting_type_id in (select id from meeting_types where slug in ('bishopric-meeting', 'ward-council', 'youth-council'))
  and not exists (
    select 1 from meeting_templates existing
    join meeting_elements eme on eme.id = existing.element_id
    where existing.meeting_type_id = mt.meeting_type_id
      and coalesce(existing.format_key, '') = coalesce(mt.format_key, '')
      and eme.key = 'building_assignment_reminder'
  );

-- 5. Same seeding, for already-seeded non-archived meetings of these
--    three types.
insert into meeting_planned_elements (meeting_id, element_id, sort_order, slot_count)
select mpe.meeting_id, bar.id, mpe.sort_order + 1, null
from meeting_planned_elements mpe
join meeting_elements me on me.id = mpe.element_id and me.key = 'closing_prayer'
join meetings m on m.id = mpe.meeting_id
cross join (select id from meeting_elements where key = 'building_assignment_reminder') bar
where m.meeting_type_id in (select id from meeting_types where slug in ('bishopric-meeting', 'ward-council', 'youth-council'))
  and m.stage <> 'archived'
  and not exists (
    select 1 from meeting_planned_elements existing
    join meeting_elements eme on eme.id = existing.element_id
    where existing.meeting_id = mpe.meeting_id and eme.key = 'building_assignment_reminder'
  );
