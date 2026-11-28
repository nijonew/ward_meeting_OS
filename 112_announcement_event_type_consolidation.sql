-- One-time data cleanup, 2026-11-28 -- the user's own request, after
-- dropping "Ongoing Event" and renaming "Single Event" to "Event(s)"
-- in ANNOUNCEMENT_TYPES (lib/data/announcement-constants.ts): "Yes,
-- write the migration and I changed my mind and lets change all
-- 'Single Event' items to the new Event(s) label."
--
-- Renames every already-stored announcement_type of either retired
-- value to the new "Event(s)" value, so old and new submissions all
-- read consistently going forward -- nothing is left stranded as an
-- "Other: <old value>" fallback in the submit/edit form or Table
-- Admin. Idempotent -- a second run matches nothing, since no row is
-- left with either old value after the first.
update announcements
set announcement_type = 'Event(s)'
where announcement_type in ('Single Event', 'Ongoing Event');
