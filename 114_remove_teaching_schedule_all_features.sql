-- 114_remove_teaching_schedule_all_features.sql
--
-- Removes the four "all ..." Teaching Schedules aggregates from the
-- feature catalog (migration `104`, confirmed run) -- the user's own
-- reversal: "for youth teaching schedules lets just have the option
-- for each class. no 'all classes', 'all YM', 'all YW', etc. just the
-- names of each class as a feature."
--
-- `teaching_schedule_all` also granted the two adult classes (Elders
-- Quorum/Relief Society), not just youth ones -- removing it means
-- anyone who relied on it for broad access now needs all 8 remaining
-- individual class features granted directly instead of one checkbox.
--
-- `calling_features.feature_key` is `references features(key) on
-- delete cascade`, so deleting these four catalog rows also removes
-- any grant of any of them to any calling automatically -- nothing
-- extra to clean up there. Same precedent as migrations `061`/`113`.
--
-- Idempotent: safe to re-run.

delete from features
where key in (
  'teaching_schedule_all',
  'teaching_schedule_all_youth',
  'teaching_schedule_all_ym',
  'teaching_schedule_all_yw'
);
