-- Adds a free-text Notes field to teaching_assignments, 2026-11-28 --
-- the user's own request: "Please add a populatable note field to
-- each entry in the YM/YW lessons planning table? That field would be
-- visible from the public view." Editable on both Teaching Planning
-- pages (shared `TeachingGridForm`, no per-domain toggle), shown
-- read-only on YM/YW Lessons specifically (`TeachingGridReadOnly`'s
-- new `showNotes` prop) -- see that component's own comment for why
-- Elders Quorum / Relief Society Lessons doesn't get it without being
-- asked.
alter table teaching_assignments add column if not exists notes text;
