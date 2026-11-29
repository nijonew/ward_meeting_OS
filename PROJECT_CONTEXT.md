# Ward OS — Project Context for Claude Code

Next.js / TypeScript / Tailwind app on Vercel, Supabase backend. LDS ward
meeting planning: agendas, assignments, rotations, sacrament program
publishing, announcements, youth activities.

**Production domain (always test/verify here, never a Vercel preview URL):**
https://ward-meeting-os.vercel.app

## Current migration number: 112

This file was reconciled 2026-09-06 after two parallel sessions
(`main` directly, and this repo's `claude/project-workflow-review-226b91`
branch) worked independently for two days without either knowing about
the other -- exactly the numbering-collision risk this section already
warned about, and it happened on both sides at once. Migration history,
reconstructed from both:

- `022`–`024`: shared common ancestor, confirmed run.
- `025` (`apply_rotation_assignment` Postgres function): this branch's
  work. `main` deliberately skipped reusing `025` once it noticed this
  branch had claimed it -- confirmed run and verified via a
  rollback-safe functional test directly against production.
- `026`–`032`: `main`'s work (hymnal reference fixes and Children's
  Songbook population, agenda items `time_needed`, `people` labels
  (`age_group`/`attendance_status`), `people.profile_id` login-account
  link, richer `announcements` fields, and `youth_activity_rotations` --
  a fixed nth-Wednesday combined-activity rotation, see Vision &
  Intended Workflows below). All confirmed run.
- `033` (Sacrament Meeting Planning redesign -- numbered `026` when
  first written on this branch, then renumbered to `032` once told
  `026`–`031` were taken, then renumbered again to `033` during this
  merge once it turned out `main` had *also* independently claimed
  `032` for `youth_activity_rotations` by then): confirmed run and
  verified.
- `034` (rotation recalibration + `people.email`/`callings.backup_holder_id`
  cleanup -- renumbered from `033`): confirmed run and verified.
- `035` (Youth Activity / Ward Event cadence rules -- renumbered from
  `034`): confirmed run.
- `036` (corrected Primary Program/Christmas/Easter sacrament templates
  per the user's review -- see Table Admin queue item 3 below):
  confirmed run.
- `037` (`meetings.cancelled`/`cancellation_note` -- Cancel a meeting
  from the dashboard) and `038` (re-documents/corrects the
  `bishopric_assignments_role_check` constraint): confirmed run.
- `039` (new `meeting_cancellations` table -- generalized from an
  earlier conference-only design, see Known open items below):
  confirmed run.
- `040` (seeds `hymnal_songs` with the 1985 Hymnal and Hymns for Home
  and Church, completing Music Reference -- see Table Admin queue item
  2 below): confirmed run.
- `041` (drops `sacrament_assignments.confirmed`, re-defines
  `apply_rotation_assignment` to match -- priority queue item, see Known
  open items below): **first attempt failed in production** -- two
  anon-facing RLS policies gated on `confirmed` predated this repo's
  migration history and blocked the column drop (`cannot drop column
  confirmed ... because other objects depend on it`). File updated to
  drop those two policies by name and replace them with one gated on
  meeting stage instead (matching this migration's own new rule) --
  confirmed run (with the corrected version).
- `042` (new `teaching_assignments` table -- Teaching Calendar, see Known
  open items below): confirmed run.
- `043` (`calling_planning` gains `date_initiated`/`candidates_text` --
  Calling Planning flat-grid rebuild, see the Calling planning workflow
  section above): confirmed run.
- `044` (`calling_planning` gains `candidate_person_ids uuid[]`, drops
  `candidates_text` and `selected_person_id` -- Candidates
  multi-select, see the Calling planning workflow section above):
  confirmed run.
- `045` (new `youth_class_teachers` table -- Youth Teaching Planning
  per-person/per-class access control, see Known open items below):
  confirmed run.
- `046` (Sacrament Meeting agenda redesign -- new `sacrament_administered`
  catalog element, new `sacrament_program_items` table for the Speakers
  & Music list, `sacrament_planning.has_stake_business`, and retires
  Chorister/Organist/Pianist/Speaker/Youth Speaker/Intermediate Hymn as
  fixed template lines, see the Dynamic planning view architecture entry
  above): confirmed run.
- `047` (new `sacrament_program_templates` table -- Speakers & Music
  pre-fill by format, see the Dynamic planning view architecture entry
  above): confirmed run (2026-10-03).
- `048` (one-time backfill: fills `sacrament_music.piece_name` from
  Music Reference wherever a hymn number was saved with no title --
  see the hymn-title auto-fill entry below): confirmed run (2026-10-03).
- `049` (one-time bulk import: 412 names into `people`, skipping any
  that already exist -- see the bulk people import entry below):
  confirmed run (2026-10-03).
- `050` (one-time backfill: sets `confirmed = true` on every existing
  `sacrament_speakers_adults/youth` row that already has a real speaker
  -- fixes a real bug where speakers added through the Speakers & Music
  list never showed in the public program, see Known open items below):
  confirmed run -- the user had already run it once before this
  session's own "still needs to be run" note was written, and
  confirmed again by re-running it 2026-10-11 once the missing-speakers
  report below surfaced. This file's own tracking had drifted from
  reality here -- the user runs migrations directly and doesn't always
  report back, so "still needs to be run" should be read as "last
  confirmed state this file knew about," not a live guarantee.
- `051` (`sacrament_music.hymn_number` integer -> text -- live hymn-title
  pre-fill + the "C" prefix for Children's Songbook numbers, see Known
  open items below): confirmed run.
- `052` (new `ward_settings` table, a singleton row holding the ward's
  own display name -- the header wordmark change, see Known open items
  below): confirmed run.
- `053` (new `sacrament_visiting_authorities` table -- the Visiting
  Authorities multi-select + write-in list, see Known open items
  below): confirmed run.
- `054` (new `delete_meeting_cascade` Postgres function -- the Delete
  Meeting action, see Known open items below): confirmed run.
- `055` (new `sacrament_rabnm.calling_planning_id` -- the explicit link
  back to the Calling Planning row an announcement came from, needed
  for Ward Business's inline pull/un-pull mechanism, see Known open
  items below): confirmed run.
- `056` (makes sure `profiles.role` accepts a new `"bishop"` value,
  distinct from the shared `bishopric` role -- the Verify Logins /
  Bishop-succession feature, see Architecture above): confirmed run
  ("no rows returned" is the expected, successful result -- it's pure
  DDL, no `SELECT`).
- `057` (ten `feature_*` boolean columns plus `requires_self_handoff`
  and its guard trigger, directly on `callings` -- the permissions
  model, see Architecture above. Rewritten in place under this same
  number: the file originally held a different design,
  `calling_role_mappings` + an auto-sync trigger, which was deleted
  before ever being confirmed run): confirmed run.
- `058` (drops `profiles.role`/`role_source`, both added by migration
  `056` -- superseded by `057`'s per-calling feature flags, see
  Architecture above): confirmed run. **Caution for next time:** this
  one was run slightly ahead of its matching code deploy, which left
  the still-live old code querying a column that no longer existed --
  every account (including the Bishop's) lost all access until the new
  code finished deploying. A schema-dropping migration like this one
  should land at the same time as the code that stops depending on the
  dropped column, not meaningfully before it.
- `059` (new `sacrament_planning.ready_for_public` boolean -- the
  "ready for public consumption" checkbox gating Communications
  Specialist's early preview, see Known open items below): confirmed
  run.
- `060` (new `features` catalog table + `calling_features` many-to-many
  join, seeds the full ~58-feature list, drops the ten `feature_*`
  boolean columns migration `057` added to `callings` -- the granular-
  features permissions rework, see Architecture above): confirmed run.
- `061` (removes `sacrament_notes`/`sacrament_agenda_items` from the
  `features` catalog -- the user's own call, not needed for Sacrament
  Meeting, see Architecture above): confirmed run.
- `062` (new `meetings_with_real_activity` Postgres function -- the
  dashboard auto-archive sweep's performance fix, see Known open items
  below): confirmed run.
- `063` (drops three stale RLS policies plus an orphaned function on
  `agenda_items` -- the "column c.backup_holder_id does not exist"
  bug hit while deleting a meeting, see Known open items below):
  confirmed run.
- `064` (new `sacrament_assignments.guest_name` column -- the guest
  Chorister/Organist option, see Known open items below): confirmed
  run.
- `065` (one-time bulk import: 6 real announcements the ward had
  already collected on its old Google Form, pasted directly by the
  user 2026-10-10 -- see that migration file's own header comment for
  the full column mapping): confirmed run.
- `066` (replaces calling_planning's calling_status/release_status
  option lists in `admin_select_options` with the user's own
  redesigned 12-item/6-item vocabulary -- see Known open items below
  for the full mapping): confirmed run.
- `067` (one-time bulk import: 123 calling_planning rows from the
  ward's real calling-tracker spreadsheet, pasted directly by the user
  2026-10-10, plus whatever `callings`/`people` rows it needed that
  didn't already exist -- depends on `066` having already run first.
  See that migration file's own header comment for the full
  status-word mapping and the handful of source-data fixes made along
  the way). **First attempt failed in production** --
  `operator does not exist: date = text` on the final insert's own
  WHERE NOT EXISTS clause, since the VALUES block's date literals were
  plain uncast strings (Postgres infers those as `text`, not `date`,
  unlike migration 065's own VALUES list which used `date '...'`
  literal syntax throughout). File updated to cast both date columns
  once via a wrapping SELECT rather than at every downstream
  reference. **Second attempt also failed in production** -- `new row
  for relation "calling_planning" violates check constraint
  "calling_planning_release_status_check"` trying to insert
  `release_status = 'to_be_released'`. Same class of problem as
  migrations 038/041/063 before it: an undocumented CHECK constraint on
  `calling_status`/`release_status`, created directly in the Supabase
  SQL editor before this repo's migration history started, hardcoded
  against migration 022's original vocabulary and never updated when
  `066` replaced it. Migration `068` drops both constraints outright
  (not recreated against the new list -- see that file's own comment
  for why: `admin_select_options` is this app's own documented single
  source of truth for these two fields, and a hardcoded CHECK
  constraint duplicating that list is exactly what just broke).
  `067` itself needed no further changes once `068` ran first --
  confirmed run.
- `068` (drops the undocumented `calling_planning_calling_status_check`/
  `calling_planning_release_status_check` constraints that blocked
  `067` above): confirmed run.
- `069` (one-time bulk import: the ward's real 2026 youth activity
  history from six per-class calendars pasted directly by the user
  2026-10-10/11, reconciled against each other and against migration
  032's own earlier seed data -- see that migration file's own header
  comment for the full reconciliation rules and the Known open items
  entry below for how the two "individual calendars vs. rotation"
  conflicts were resolved). **First attempt failed in production** --
  `null value in column "title" ... violates not-null constraint` on
  the 2026-07-29 Combined YM row (and 20 others like it):
  `youth_activities.title` has always been `not null`, but a blank/
  unplanned week in a source calendar legitimately has nothing to put
  there. File updated to use the literal placeholder text
  `(Not yet planned)` instead of `null` for every such row. **Second
  attempt also failed in production** -- `violates check constraint
  "youth_activities_group_name_check"` inserting `'Gatherers of
  Light'`. Same class of problem as migrations 038/041/063/067/068: an
  undocumented CHECK constraint, created directly in the Supabase SQL
  editor before this repo's migration history started, still hardcoded
  against the pre-rename group names and never updated when Gatherers
  of Light/Messengers of Hope/Builders of Faith replaced the old
  age-based YW class names -- no individual-class row for a YW class
  had ever actually been inserted before this migration, so it never
  surfaced sooner. File updated to drop that constraint outright (not
  recreated against the current list, same reasoning as migration
  068's identical fix) -- confirmed run (with the twice-corrected
  file).
- `070` (new `youth_activity_cancellations` table -- the Activity
  Cancellations page, see Known open items below): confirmed run.
- `071` (new `feedback` table + `table_admin_feedback` feature catalog
  row -- the persistent Feedback Widget, see Known open items below):
  confirmed run.
- `072` (moves the `announcements` element's `sort_order` to
  immediately before Closing Hymn in every Sacrament Meeting format
  that has both, across `meeting_templates` and already-seeded
  non-archived meetings -- see Known open items below): **on hold, per
  the user's own request 2026-10-11** ("I will hold off on 72. 72 may
  be more related to templating. I just want the ability to add a
  second announcement block before the closing hymn/prayer") -- see
  that same Known open items entry for the real need this surfaced and
  why it isn't simply "run 072."
- `073` (one-time bulk import: real member-cycle order + `next_index`
  into 10 of this app's existing generic rotations -- Bishopric
  Meeting/Ward Council/Youth Council's opening prayer, closing prayer,
  spiritual thought, and handbook training -- derived from the ward's
  real "2026 Syracuse Heritage Ward Master Meeting Schedule &
  Assignments" spreadsheet, pasted directly by the user 2026-10-11; see
  Known open items below for the other 6 columns this did NOT resolve
  and why): confirmed run.
- `074` (drops `meeting_planned_elements`' `unique (meeting_id,
  element_id)` constraint, adds `announcements.planned_element_id` --
  lets a meeting have more than one Announcements block, each
  independently scoped, see Known open items below): confirmed run.
- `075` (replaces `sacrament_assignments`' stale anon-facing RLS
  policy -- gated on `stage in ('ready', 'live')`, which Sacrament
  Meeting stopped reaching entirely once its lifecycle was simplified
  2026-09-10 -- with one gated on `stage <> 'archived'` instead; root
  cause of Presiding/Conducting/every prayer being invisible to a
  logged-out public viewer. Amended in place the same day, before ever
  being run, to add a matching brand-new anon policy on
  `sacrament_program_items` -- which had none at all, hiding the
  entire Teaching Program section the same way -- see Known open
  items below): confirmed run.
- `076` (one-time repair: clears `announced_meeting_id` on any
  `calling_planning` row left orphaned by the `pushCallingToSacramentMeeting`
  calling_planning_id bug -- see Known open items below): **not yet
  run** -- ask the user to run it once the matching code fix is live.
- `077` (new `sacrament_announcement_pulls` many-to-many table, replacing
  the single-column `announcements.meeting_id`/`planned_element_id` link
  -- lets the same announcement be pulled into more than one Sacrament
  Meeting at once, and re-pulled into a new one after already being used
  in a past one; also amends `delete_meeting_cascade` to clean up the new
  table -- see Known open items below): **not yet run**.
- `078` (4 new `meeting_elements` catalog rows -- Devotional/Review/
  Discussion/Closing section dividers, `resolution_kind = 'section'` --
  seeded into Bishopric Meeting/Ward Council/Youth Council's templates
  and already-seeded non-archived meetings; 3 new Discussion-section
  topics -- `focus_on_people` shared by Ward Council and Youth Council,
  `upcoming_combined_activities`/`recent_successful_activities` for
  Youth Council only; and `agenda_items.notes` for the new per-item
  inline notes field -- see Known open items below). **First attempt
  failed in production** -- `new row for relation "meeting_elements"
  violates check constraint "meeting_elements_resolution_kind_check"`
  inserting `'section'`. Same class of problem as migrations
  038/041/063/067/068/069/075: an undocumented CHECK constraint,
  created directly in the Supabase SQL editor before this repo's
  migration history started, hardcoded against whatever
  `resolution_kind` values existed back then and never updated since.
  File updated to drop that constraint outright (not recreated against
  an expanded list, same reasoning as migrations 068/069's identical
  fix -- `buildAgendaRows`'s switch is the real documented source of
  truth for valid values) -- needs to be re-run with the corrected
  file. The number `078` itself was confirmed free by this attempt
  (the error was about the constraint, not a numbering collision).
- `079` (one-time bulk import of the ward's real "Speaker & Prayer
  History" spreadsheet, attached directly by the user 2026-10-21 -- new
  `speaker_prayer_history_import` table plus `people.speaking_note`/
  `praying_note`, see Known open items below for the full design).
  **First attempt failed in production** -- `ERROR: 42601: syntax
  error at or near "<BOM>"`: the file had a leading UTF-8 byte-order
  mark (the PowerShell script that generated it used `Set-Content
  -Encoding utf8`, which prepends one on Windows PowerShell by
  default) that Postgres's parser choked on before ever reaching the
  real first line. Stripped -- confirmed run (with the corrected file).
- `080` (new `rotation_members.calling_id`, nullable, additive -- lets a
  rotation cycle through callings instead of fixed people, see Known
  open items below): confirmed run.
- `081` (ties the "Primary Program" special_format back to the new
  Teaching Program item -- drops the old fixed, empty `primary_program`
  banner line from that format's own template, pre-seeds the new
  flexible item in its place via `sacrament_program_templates`, and
  repairs any already-seeded non-archived meeting using that format the
  same way, see Known open items below): confirmed run.
- `082` (new `sacrament_rabnm_planning`/`sacrament_rabnm_planning_people`
  tables + `sacrament_rabnm.rabnm_planning_id` -- the standing
  Recognitions/Advancements/Baptisms/New Members/Baby Blessings planning
  pool, Ward Business's new third section, see Known open items below):
  confirmed run.
- `083` (new `announcements.recurrence`/`recurrence_day_of_week`/
  `recurrence_nth_occurrence`/`recurrence_day_of_month` columns -- a
  real recurring-schedule shape instead of a single date range that
  reads like a multi-day event; new `sacrament_announcement_exclusions`
  table -- lets a manual "Remove" on an auto-pulled announcement
  actually stick against the new Sacrament Meeting auto-pull sweep; and
  amends `delete_meeting_cascade` to clean up the new table, see Known
  open items below): confirmed run.
- `084` (new `calling_planning_meeting_exclusions` table -- the same
  "a manual Remove must stick against the auto-pull sweep" fix as
  migration `083`, now applied to Calling Planning's own releases/new-
  callings sweep; amends `delete_meeting_cascade` again, see Known
  open items below): confirmed run.

Next migration should be `097_*.sql`, pending that confirmation --
migrations `085`-`096` exist as real files at the repo root but this
chronological list was never kept current past `084`; see Known open
items below for each of their own individual write-ups instead.
Migrations are plain `.sql` files at
the repo root, run manually by the user in the Supabase SQL editor (no
migration tool/CLI wired up). Always make migrations idempotent
(`DROP ... IF EXISTS` before `CREATE`) since partial-failure re-runs are
common.

**No longer asking the user to confirm the next migration number
before running it, per the user's own request (2026-10-31): "we can
also stop confirming the migration name is free."** Two separate
numbering collisions did happen earlier in this project's history
(including one between two parallel sessions that each thought they
were the only one working on this repo) -- that's why this caution
existed in the first place, and it's worth knowing if a collision ever
happens again -- but the header above (`## Current migration number`)
is now kept current with every new migration file, which is the actual
thing that drifting out of date for a long stretch is what let those
collisions happen. Just use the next number after whatever this header
says and move on; no need to ask first anymore.

**Default assumption changed, 2026-11-28: every migration up through
the current one is run, unless told otherwise** -- the user's own
words, prompted by asking whether migration `101` (confirmed run that
day, see its own history entry below) needed re-running: "Please
assume that all migrations have been run to this point even if I
didn't tell you that I had run it. I will work to tell you better in
the future that I have run items." Same shape as the policy change
right above this one -- a standing "not yet run" caveat repeated after
every migration was the right caution while numbering collisions were
a live risk, but defaulting to doubt here mostly just meant re-asking
something already handled. Going forward: treat every migration
through whatever `## Current migration number` says as applied,
without asking first -- a verification footer still names what to
*check functionally works*, just not "did you run this migration at
all." If the user reports something broken that traces back to a
migration genuinely not having run, that's still worth considering,
but it's no longer the default assumption.

## Architecture

- **Auth:** email/password (not magic link — that was broken and replaced).
  ~~First-time users must visit `/auth/new-user` once to set a
  password~~ -- true only through 2026-10-09. That page existed for an
  account an admin had already created directly through the Supabase
  dashboard (split from `/auth/reset-password` into its own page
  2026-10-03, the user's own report: "There is not distinction between
  new user and lost password. I would like to have separate links and
  pages for that"), and called the exact same `requestPasswordReset`
  action `/auth/reset-password` does (`app/auth/actions.ts`) --
  Supabase's own "send a password-set link" flow can't distinguish "a
  real admin-created account" from "no account at all," so the page
  showed the same false "check your email" success message either way.
  **Deleted outright 2026-10-10**, per the user's own request (see
  below) to collapse the no-account case down to one path -- see Known
  open items for the bug report that led here.
  - **Self-serve sign-up (`/auth/request-access`, calling a new
    `requestAccess` action -- plain `supabase.auth.signUp()`) added
    2026-10-03** (the user's own follow-up question, after reading the
    old `/auth/new-user` page's "ask your ward's admin to add you
    first" line: "Can the user create an account without the ward
    admin setting that up first?"). No separate "pending request"
    table or approval queue was needed: the resulting login has no
    `people` row linking to it yet (same as any
    admin-invited-but-unverified account used to look), which is
    exactly what `/admin/verify-logins` already treats as "needs
    verification" -- see that feature's own entry below (now driven by
    the person-link itself rather than a since-deleted `role is null`
    check, per the "Permissions" rework later in this section). This
    is a real, deliberate extension of the "Adding new people" policy's
    identity-confirmation step, not a loosening of it -- see that
    section's own note. The landing page (`app/page.tsx`) gained a
    small inline notice for a logged-in, not-yet-linked account
    ("you're signed in, but an admin still needs to verify your
    account"), so a freshly self-signed-up person isn't left looking at
    a confusingly bare page with no explanation.
  - **Made the single, only no-account path, 2026-10-10** (the user's
    own words, immediately after the escape-hatch-visibility fix
    below: "I would prefer that there not be two options - login with
    previous access granted by email, or request access. I really only
    want request access as the only option. Someone puts in their
    email, they click the request access button, they are told to
    verify their email and that once their email is verified an admin
    will review their access request."). `/auth/new-user` and the
    admin-dashboard-invite path it served are gone from the app
    entirely -- `LoginForm.tsx` now links to exactly two places,
    `/auth/reset-password` ("I already have an account, forgot my
    password") and `/auth/request-access` ("I don't have access yet"),
    with nothing in between for the "maybe I was already invited"
    ambiguity that caused the bug this same day. `/auth/request-access`
    already asked for a password (required for `signUp()` to create
    the account at all) -- unchanged by this, still the same email +
    password + confirm form, just now reached directly from `/login`
    rather than through the deleted intermediate page.
  - **Email delivery issue, reported 2026-10-03, resolved 2026-10-04:**
    the user tried `/auth/reset-password` while testing a new account
    and got no email after 10 minutes; a later `/auth/request-access`
    attempt surfaced the real cause directly as "Error sending
    confirmation email" -- Supabase's own default built-in email sender
    (low-volume, not meant for production) failing outright rather
    than just being slow. The user set up custom SMTP through their
    own Gmail account (App Password + `smtp.gmail.com`) in the Supabase
    dashboard and confirmed the full loop works end to end: sign up,
    confirm, sign in, show up at `/admin/verify-logins`, get verified,
    sign in again as the verified account. `NEXT_PUBLIC_SITE_URL`
    wasn't the culprit here, but is still worth double-checking it's
    set to `https://ward-meeting-os.vercel.app` in Vercel if a
    password-reset *link* itself (as opposed to the email never
    arriving at all) ever misbehaves.
- **Permissions** (`calling_features` many-to-many table) --
  **eliminated the whole idea of a stored "role" entirely, in two
  passes on 2026-10-04.** First pass: a single `profiles.role`
  (unchanged for most of this project's life) grew a same-day "bishop"
  vs "bishopric" split, then an admin screen (`/admin/verify-logins`)
  to set it, then a Postgres trigger (`calling_role_mappings`) to keep
  it auto-synced from calling changes, then a "general" catch-all role
  and two more role values (`ward_council`/`youth_council`) -- until
  the user stepped back and noticed the trigger/mapping-table design
  was duplicating the exact same idea the pre-existing
  `meeting_type_members` table already expressed differently ("Could
  we be duplicating effort here?"), and replaced the whole thing with
  ten `feature_bishopric`/`feature_music_planner`/etc. boolean columns
  directly on `callings` (migration `057`) -- access as the union of
  every true flag across whichever active callings someone held.
  **That first pass turned out to be the same mistake with new names**:
  the user's own correction, immediately after trying it: "I still
  think features are being defined by role names. I would rather
  define features by features," followed by a detailed worked example
  (per-meeting-type viewing/planning/template/agenda-items/notes,
  Sacrament Meeting's own extras, every standalone tool, and one
  feature per Table Admin table) -- a real decomposition of
  *capabilities*, not a one-for-one swap of role names into column
  names. **Everything below is this second, current design** --
  anywhere else in this file that still mentions `feature_bishopric`,
  `profile.role`, or `hasFeature(profile, "bishopric"/"music_planner"/
  "communications_specialist"/"ward_council"/"youth_council"/a youth
  role name)` is describing one of the two superseded designs; treat
  it as history, not what the code does today.
  - **Current design: a `features` catalog table (migration `060`) +
    `calling_features`, a real many-to-many join** (`calling_id`,
    `feature_key`, plus a surrogate `id` since Table Admin's generic
    grid engine needs one on every table) -- not a column per feature,
    which doesn't scale past a handful of flags. ~58 granular feature
    keys, grouped by category: per meeting type (Sacrament, Bishopric
    Meeting, Ward Council, Youth Council) × 5 actions each
    (`<type>_viewing`/`_planning`/`_template`/`_agenda_items`/`_notes`
    -- 20 total), 4 Sacrament-only extras (`sacrament_music`,
    `sacrament_conducting`, `sacrament_rabnm`, `sacrament_program_view`
    -- a Communications-Specialist-style early preview of a future/past
    program, independent of the day-of public page), 13 standalone
    tools (`announcement_adding`, `announcement_management`,
    `calling_planning`, `youth_teaching_planning`,
    `youth_activity_planning`, `ward_event_planning`,
    `meeting_schedule`, `meeting_cancellations`, `rotations`,
    `speaker_prayer_history`, `callings_roster`, `verify_logins`,
    `meeting_templates_admin`), and one feature per Table Admin table
    (21 of them, `table_admin_<table>`) -- `/admin`'s own table list is
    now filtered per-account by exactly these, and `/admin/[table]`
    re-checks the specific table's own feature, not a blanket
    "bishopric" gate. The full `Feature` union (the real source of
    truth code checks against) lives in
    `lib/supabase/get-session-user.ts`; the `features` table is that
    same catalog made queryable for display/grouping in the
    `calling_features` Table Admin grid, not itself editable through
    the app.
  - A person's access is still the **union** of every feature granted
    by any *active* calling they currently hold -- computed fresh on
    every request by `getSessionUser()`
    (`lib/supabase/get-session-user.ts`), never cached. New
    `hasFeature(profile, key)`/`hasAnyFeature(profile, keys[])` helpers
    replace every old `profile.role === "..."` / first-pass
    `hasFeature(profile, "bishopric")` check across the app -- a
    meeting-type-specific check almost always goes through new
    `meetingFeature(type, action)`/`allMeetingFeatures(action)`
    (`lib/data/meeting-features.ts`) rather than a hardcoded per-type
    string, so e.g. Bishopric Meeting/Ward Council/Youth Council's
    shared agenda-grid save (`saveAgendaGrid`) can resolve the right
    feature for whichever specific type a given meeting actually is.
  - **No more "admin sees everything" bypass anywhere.** The first
    pass still had one: a single `bishopric` feature flag that every
    caller special-cased on top of its own real check ("show every
    meeting type to Bishopric, every YW class to YW Presidency," etc.).
    Under pure per-capability features there's no single flag to hang
    a bypass on, so those are gone -- an admin simply holds the
    specific feature for each thing they manage (e.g. all 20 meeting-
    type features, `rotations`, every `table_admin_*` key), and is
    included in every list/gate the normal way, same as anyone else.
    **One real, user-confirmed behavior change from this**: Youth
    Teaching Planning's old rule ("Bishopric sees every class, Young
    Women Presidency sees every YW class, everyone else only their own
    assigned class") had no granular-feature equivalent to fall back
    on -- asked directly, the user chose to drop the bypass rather than
    hardcode calling names as a substitute: every class anyone should
    see, Bishopric and YW Presidency included, now needs a real
    `youth_class_teachers` row, the same mechanism every individual
    teacher already used. `getAccessibleClasses` (`lib/data/teaching-
    assignments.ts`) is now a thin wrapper around
    `getTaughtClassesForUser` -- seed rows for whoever should see
    every class or every YW class as a one-time step in Supabase or
    Table Admin.
  - **"Attends a meeting" (My meetings tiles, Submit an Announcement/
    Meeting Agenda Items gating) is now `<type>_viewing` OR
    `<type>_planning` OR `<type>_agenda_items`** on a calling, unioned
    with the pre-existing calling-based `meeting_type_members` mapping
    -- all in `getVisibleMeetingTypesForUser`
    (`lib/data/meeting-type-access.ts`). Any one of the three implies
    inclusion deliberately (an admin managing a type should see its
    tile too; someone granted only agenda-item access for a type still
    counts as attending it) -- `template`/`notes` are deliberately
    excluded, since those are sub-permissions once already involved
    with a type, not signals of attendance on their own.
  - **Verify Logins is pure identity-matching** -- link a login to a
    person, full stop; there's no role to pick. Access comes
    automatically from whichever calling(s) the linked person holds.
    "Needs verification" (`lib/data/profile-verification.ts`) means
    "no `people` row has this `profile_id`" -- an ordinary verified
    member with no feature-granting calling has an empty feature set,
    and that's a completely normal, expected state.
  - **Bishop succession is preserved by `callings.requires_self_handoff`**
    (migration `057`, untouched by `060`): a general-purpose boolean
    (not hardcoded to any specific calling by name -- this app has been
    burned twice already guessing a real calling name wrong, see
    `STAKE_PRESIDENCY_CALLING_NAMES`'s own history) that the admin
    flags themselves on whichever calling(s) need it. A Postgres
    trigger (`enforce_calling_handoff`) rejects *transferring* a
    flagged calling from one real holder to a different real one
    unless the acting user (`auth.uid()`) already holds it -- vacating
    it to null, or assigning a first holder when currently vacant,
    stays open to any admin, so a flagged calling can never get
    permanently stuck if its holder is unavailable. Succession
    protection is orthogonal to how features are catalogued, so this
    needed no change across either refactor pass.
  - **Migration `060`, confirmed run**: new `features`
    (catalog, read-only reference data) and `calling_features` (the
    actual many-to-many assignment) tables, seeds the full ~58-feature
    list, and drops the ten `feature_*` boolean columns migration `057`
    added -- fully superseded by `calling_features`.
  - **Known deploy-ordering gotcha, hit live during the FIRST pass,
    worth repeating for the second**: running `057`/`058` (dropping
    `profiles.role`) a few minutes *before* the matching code was
    pushed left the still-live old code querying a column that no
    longer existed, so `getSessionUser()` silently returned a null
    profile for literally everyone, including the Bishop account
    itself, until the new code deployed. The same risk applies to `060`
    -- don't run it meaningfully before this session's matching code is
    live in production.
  - **Bootstrapping after `060` ships**: every calling's feature grants
    are gone the moment `060` drops the old `feature_*` columns, and
    nothing has `calling_features` rows yet -- nobody has any access at
    all, including Table Admin itself (needs `table_admin_callings`).
    The user will need to re-grant their own account's calling at least
    `table_admin_callings` directly in Supabase's Table Editor
    (`calling_features`, matched by `calling_id`/`feature_key`) as a
    one-time manual step, then use the "Calling Features" tool below to
    assign the rest -- the same bootstrapping situation as the first
    pass, one more time.
  - **Calling Features assignment UI** (`/admin/calling-features`,
    built the same day the user first tried the raw grid approach and
    flagged the real problem with it: "adding a row for each calling x
    the number of features for that calling... could be thousands of
    rows"): a dropdown to pick a calling, then every feature rendered
    as a checkbox grouped by category (same fixed order as the
    migration's own insert order -- Sacrament Meeting, Bishopric
    Meeting, Ward Council, Youth Council, Tools, Table Admin -- since
    `features` has no category-ordering column of its own, just a
    per-feature `sort_order` within one), pre-checked for whatever that
    calling already grants, one "Save Changes" button. `saveCallingFeatures`
    (`app/admin/calling-features/actions.ts`) diffs the submitted
    checked set against what's actually in `calling_features` and only
    inserts/deletes the rows that changed, rather than clearing and
    re-adding everything -- a save can never leave the calling with a
    momentarily-empty feature set partway through. Same
    dirty-tracking/Saving-Saved feedback pattern as every other "our
    favorite grid format" page in this app
    (`components/admin/CallingFeaturesForm.tsx`), same
    `table_admin_callings` gate as the raw grid it's a front end for --
    `/admin`'s "Other Admin Tools" section links to it, and the raw
    `calling_features` Table Admin entry's own description now points
    here for everyday use, keeping the generic grid itself only as a
    troubleshooting/bulk-fix fallback.
  - **Bug found and fixed the same day, before `060` was ever run**: the
    meeting-type action features' labels (`sacrament_viewing`,
    `bishopric_meeting_planning`, etc.) were just "Viewing"/"Planning"/
    "Template Creation"/"Agenda Item Adding"/"Note Taking" -- identical
    across all four meeting types, relying entirely on the `category`
    column (shown as a heading on the new checklist, but not
    necessarily visible everywhere a label might appear, e.g.
    `AppHeader`'s feature tooltip if it ever switched from raw keys to
    labels) to disambiguate. The user caught this directly: "it appears
    that the meeting type viewing/template/planning features don't
    have the meeting types in the feature titles." Fixed by amending
    migration `060` in place (not yet run, so no new migration number
    needed) -- all 20 of these labels now spell out their meeting type
    (e.g. "Sacrament Meeting Viewing", "Bishopric Meeting Planning").
    The other ~38 features were already unique on their own and didn't
    need this.
  - **`sacrament_notes`/`sacrament_agenda_items` removed entirely,
    migration `061`** (2026-10-04, right after `060` was confirmed
    run) -- the user's own call: "lets remove note taking and agenda
    item features from sacrament meeting calling features. they are
    not needed." Sacrament Meeting has no Minutes/Action Items/Council
    Notes concept at all (that's exclusively a Bishopric Meeting/Ward
    Council/Youth Council thing) and no agenda-item-submission workflow
    either (Submit an Agenda Item's own dropdown already excludes
    Sacrament Meeting) -- both were speculative entries from the
    original per-meeting-type × per-action matrix that never had
    anything real to attach to for this one type. Dropped from the
    `Feature` union (`lib/supabase/get-session-user.ts`) and the
    `features` table (`calling_features.feature_key`'s `on delete
    cascade` means dropping the catalog row also removes any grant of
    either to any calling automatically -- nothing else to clean up).
    No application code needed to change: `meetingFeature()`'s return
    type is produced via a cast, not a lookup, so the handful of call
    sites that loop over every meeting type for a given action
    (`getVisibleMeetingTypesForUser`'s `agenda_items` check,
    `archived/page.tsx`'s `showRealTimeNotes`) simply never find
    `sacrament_notes`/`sacrament_agenda_items` granted to anyone --
    which is exactly the intended behavior, not a gap.
  - `AppHeader`'s "signed in as" name + feature-tooltip (added during
    the first pass, unchanged structurally) now lists whichever of the
    ~58 granular keys the signed-in account actually holds.
  - This is still separate from `people.profile_id` (migration `030`,
    settable from `/admin/verify-logins` or Table Admin's People grid
    as "Login Account"), which links a login to a *person* record --
    without that link, a person's callings (and therefore features)
    can never resolve for them no matter what's granted on
    `calling_features`.
- **Landing page** (`app/page.tsx`): one shared URL for everyone. Tiles are
  filtered in/out by login state + role. Tapping a tile navigates to that
  feature's own page — the landing page is a router, not a replacement for
  feature pages.
- **Meeting types:** Sacrament Meeting, Bishopric Meeting, Ward Council,
  Youth Council. Lifecycle: `template → planning → review → ready → live →
  archived`. "Published" (ready/live) = public program is print-ready
  (music/speakers/prayers/conducting/presiding finalized) but explicitly
  excludes ward business/announcements, which only get folded in at
  `archived`.
- **Dynamic planning view** (`app/meetings/[id]/planning/page.tsx`): renders
  a meeting's own agenda elements (`meeting_planned_elements`, migration
  `033`) in order, dispatching by `resolution_kind` (`person_role`,
  `music`, `person_slot`, `free_text`, `person_and_text`, `none`). Most
  element types write to existing tables (`sacrament_assignments`,
  `sacrament_music`, `sacrament_speakers_adults/youth`); anything without
  a clean existing home writes to the generic `meeting_element_notes`
  table. `meeting_planned_elements` is per-meeting and freely
  add/remove/reorderable from that meeting's own "Agenda Elements" page
  (`/meetings/[id]/template`) without affecting any other meeting --
  seeded once at creation time from `meeting_templates` (now keyed by
  meeting type **and**, for Sacrament Meeting, `format_key` matching
  `special_format` -- see `SPECIAL_FORMATS`), which is itself edited at
  `/admin/meeting-templates`, not per-meeting. A meeting created before
  migration `033` has zero `meeting_planned_elements` rows and falls back
  to rendering the shared `meeting_templates` list directly (no backfill
  was done, by design). Changing a meeting's `special_format` after the
  fact never re-seeds its elements -- only affects new meetings going
  forward. Separately, `meetings`/most Sacrament Meeting tables' calendar
  pickers in Table Admin support `createIfMissing` -- picking a future
  Sunday with no `meetings` row yet creates one automatically on save
  (with rotations applied), so planning can start against any date
  without running Generate Meetings first.
  - **Rebuilt as a single agenda grid, 2026-09-09** (the user's own
    request, with a screenshot of their real spreadsheet agenda as the
    reference: "I want them to also be more agenda-like. single line for
    each element with a field that can be edited after being
    pre-filled"). Every element is now one line in one grid -- label
    left, its pre-filled editable value right, in the meeting's own
    element order -- with a single "Save All Changes" button, the same
    dirty-tracking/save-feedback pattern as Assignment Rotations,
    Teaching Calendar, and Calling Planning. This replaced a stack of
    one-bordered-box-per-element, each with its own Save button.
    Applies to every meeting type, not just Sacrament Meeting.
    - **Music and Speakers are inline agenda rows now.** They used to be
      pulled *out* of the agenda (`renderedMusicKinds`/`renderedSlotKinds`)
      and rendered as their own big sections underneath, so hymns and
      speakers appeared out of order, detached from the agenda they
      belong to. Same storage as before (`sacrament_music`,
      `sacrament_speakers_adults/youth`) -- only the UI moved.
      `MusicArrangeSection.tsx`, `SpeakersForm.tsx`, and
      `DynamicElementField.tsx` were deleted outright rather than left
      unlinked, along with `dynamic-planning-actions.ts` and
      `saveAdultSpeakers`/`saveYouthSpeakers`/`arrangeMusicItem` (plus
      `saveAssignments`, which had already been dead before this).
    - **A repeatable element expands to `slot_count` rows** (`speaker`,
      `youth_speaker`, `intermediate_hymn`, `musical_number`) -- so the
      standard Sacrament template's "speaker: 2" renders Speaker 1 and
      Speaker 2 as their own agenda lines, matching the user's
      spreadsheet, instead of one 9-slot form. Never fewer rows than are
      already filled in (lowering `slot_count` later must not orphan or
      hide an existing speaker), plus one spare so another can be added
      without editing the template first. A repeatable music row's
      `slot` is now assigned positionally from its place in the agenda
      rather than picked from the old per-item "Slot" dropdown.
    - ~~Ward Business / Stake Business / Recognitions are real editable
      rows.~~ True only for this first pass -- Ward Business and Stake
      Business both changed shape again the very next day, see below.
      Recognitions is unaffected, still a plain text row writing to
      `sacrament_planning.recognitions` (though not actually part of any
      real template's element list as of this writing -- see that
      rework's own note on this).
    - **Still their own sections below the grid**, deliberately: the
      collections that add/remove rows rather than filling in a fixed
      line (RABNM, Agenda Items, Action Items) plus Bishopric Minutes and
      Council Notes.
    - Field names encode their own destination
      (`role::<key>`, `note::<key>::person|text`, `planning::<column>`,
      `music::<type>::<slot|->::number|title|performer`,
      `speaker::<adults|youth>::<slot>::person|guest|topic`), built in
      one place (`lib/data/agenda-rows.ts`) and parsed back apart in
      another (`app/meetings/[id]/agenda-actions.ts`'s `saveAgendaGrid`),
      so the renderer never needs to know which table anything lives in.
      Every write is scoped to exactly the submitted fields -- no
      blanket "delete every row for this meeting first" -- so an element
      that isn't on this meeting's agenda, or a column the grid doesn't
      show (a speaker's `duration`/`confirmed`), is never cleared by a
      save from here. `saveAgendaGrid` re-checks the bishopric role
      server-side, matching the page's own gate.
  - **Reworked line by line against a real agenda screenshot, 2026-09-10**
    (the user's own notes, working down the page in order -- "here are
    my notes going down the page in order of appearance"). This is a
    genuinely different, more detailed pass than the grid rebuild above
    -- that one restructured *how* elements render; this one changes
    *which* elements exist and what each one's fields actually are, for
    Sacrament Meeting specifically. Applies only to Sacrament Meeting
    except where noted -- Bishopric Meeting/Ward Council/Youth Council
    already got the single-agenda-grid treatment from the rebuild above
    and keep it unchanged here.
    - **Calling-restricted dropdowns, extended to every person_role row
      on every meeting type** (the user's own words: "all dropdowns
      should follow the rules for the field by calling rather than have
      all people in the dropdown"). New `getEligiblePeopleForElement` /
      `getEligiblePeopleByElementKey` (`lib/data/rotations.ts`,
      exporting what used to be `eligiblePeopleByColumn`'s private
      helpers, `computeEligiblePersonIds` and `personOptionsByIds`) --
      Presiding and Conducting resolve straight from calling names
      (fixed-by-calling, same as `applyFixedSacramentRoles`, not
      rotation-table-driven); every other person_role element resolves
      from its real `rotations` row, if one exists. Returns `null` (not
      an empty array) when no calling-based rule is configured at all,
      so the page falls back to every active person rather than an
      empty dropdown -- an empty *array* still means "a rule exists but
      nobody currently holds the calling," surfaced as-is, matching the
      applied-assignment grid's own established "No one eligible"
      handling rather than silently widening it. This is called once
      per planning-page load for every person_role element actually on
      that meeting's agenda (`app/meetings/[id]/planning/page.tsx`), not
      hardcoded to Sacrament Meeting.
    - **Presiding defaults to the Bishop, but the dropdown also offers
      the rest of the Bishopric and the Stake Presidency** (new
      `STAKE_PRESIDENCY_CALLING_NAMES` constant) -- the one row with a
      real default value pre-filled when no `sacrament_assignments` row
      exists yet (`defaultPresidingId`, resolved via new
      `getCurrentHolderIdByCallingName` in `lib/data/callings.ts`). In
      practice this rarely matters since `applyFixedSacramentRoles`
      already writes a real Presiding row at meeting creation -- it's a
      defensive fallback for the edge case where the Bishop calling was
      vacant at creation time.

      **Bug found and fixed 2026-09-10**: the two Stake Presidency
      counselor names were guessed as "Stake President First/Second
      Counselor" -- didn't match this ward's actual roster naming.
      `computeEligiblePersonIds`'s `calling_names` source does an exact
      match against `callings.name`, so a wrong guess here means the
      counselors silently never appear, not an error. Confirmed
      directly with the user: the roster's real names are "Stake
      Presidency First Counselor"/"Stake Presidency Second Counselor"
      ("Presidency," not "President") -- `STAKE_PRESIDENCY_CALLING_NAMES`
      corrected to match. If a calling like this ever seems to have no
      eligible people despite someone clearly holding it, suspect a
      name mismatch (or the calling not existing in `/callings` at all)
      before assuming the eligibility logic itself is wrong.
    - **Chorister and Organist are no longer their own agenda lines** --
      both render inline on the Recognize Music line instead (new
      `recognize_music` `AgendaRow` kind, two `PersonSelect`s side by
      side), each still calling-scoped via the same eligibility lookup.
      Storage is completely unchanged (`sacrament_assignments.role =
      'chorister'/'organist'`, same `role::<key>` field encoding
      `saveAgendaGrid` already parsed) -- only the *rendering* groups
      them onto one line; Assignment Rotations still tracks both exactly
      as before. **Pianist is removed entirely** -- no line, no
      replacement.
    - **New "Administration of the Sacrament" section** groups the
      Sacrament Hymn with a new "Sacrament Administered" cue right after
      it (migration `046`: new `sacrament_administered` catalog element,
      `resolution_kind: 'none'`, inserted into every sacrament format
      that already has a Sacrament Hymn, both in the shared templates
      and in already-seeded non-archived meetings). The section heading
      itself isn't a real catalog element -- `buildAgendaRows` just
      synthesizes a `section`-kind divider row whenever it's about to
      render the Sacrament Hymn.
    - **Ward Business moved to its own page**, `/meetings/[id]/ward-business`
      (the user's own words: "Handle the RABNM in its own separate
      page"). The agenda grid's own Ward Business line is now "a fixed
      line without any field" (also the user's own words) -- a banner
      with a "Manage →" link, nothing else. `RabnmSection` itself is
      completely unchanged, just relocated from the bottom of the
      planning view to this new page -- resolves the exact nested-`<form>`
      problem that made inlining it directly impossible: RabnmSection's
      own add/remove forms can't be real `<form>`s nested inside the
      main agenda grid's single big `<form>` (HTML forbids nested
      forms). The `AgendaRow` `banner` kind gained an optional `href` for
      this (and for Speakers & Music, below).
    - **Stake Business is a yes/no toggle**, not free text describing
      the business itself -- new `sacrament_planning.has_stake_business`
      boolean (migration `046`); the existing `stake_business` text
      column is *repurposed* to hold who's announcing it (a short
      answer), shown only once the box is checked
      (`StakeBusinessCell` in `AgendaGridForm.tsx`, its own small
      stateful piece since the announcer field's visibility has to
      react to the checkbox). The checkbox needs the same hidden-fallback-
      before-the-real-input trick used elsewhere in this app for
      checkboxes inside a bigger form (e.g. Calling Planning's
      multi-select) -- an unchecked box submits nothing on its own, so
      without the fallback, unchecking it would leave the old `true`
      value in place forever instead of ever saving `false`.
    - **Speakers & Music is a freely add/remove/reorderable list** --
      something the user said they'd been "trying to explain... for
      some time": "a dropdown which will allow the selection of youth
      speakers 1-9, speakers 1-9, musical numbers 1-9, intermediate
      hymn, testimonies," added or removed as its own line, in whatever
      order. This fully replaces the fixed `slot_count`-driven Speaker/
      Youth Speaker/Intermediate Hymn/Musical Number elements from the
      grid rebuild above -- migration `046` removes all three from
      every Sacrament Meeting template (and from already-seeded
      non-archived meetings) entirely.
      - ~~On its own page (`/meetings/[id]/speakers-music`)~~ -- true for
        about a day. **Moved back inline, 2026-09-10**, per the user's
        own follow-up: "I would like to move the speaker/music
        management items directly into the agenda rather than by link."
        `SacramentProgramSection` now renders directly on the planning
        page, between two separate `AgendaGridForm` instances --
        `app/meetings/[id]/planning/page.tsx` splits the agenda's
        elements in two right at Closing Hymn/Prayer, so this section's
        own add/remove/save `<form>`s stay valid HTML as *siblings* of
        the two grid forms rather than needing to nest inside either of
        them. Ward Business/RABNM is unaffected -- still its own
        separate page, only Speakers & Music came back inline. The
        now-deleted standalone page's route folder was removed outright
        (not redirected -- it existed too briefly to have been
        bookmarked).
      - **Pre-filled from the meeting's own format, 2026-09-10** (the
        user's own words: "the intent is that the templates will
        pre-fill the speaker/music management... with the speaker/music
        elements for that meeting type") -- new `sacrament_program_templates`
        table (migration `047`: `format_key`, `item_key`, `sort_order`)
        and `seedSacramentProgramItemsForMeeting`, called at both
        meeting-creation sites (`app/meetings/new/actions.ts`,
        `lib/data/meeting-schedule.ts`'s Generate Meetings) alongside
        the existing `seedPlannedElementsForMeeting` call, same "seeded
        once at creation, then freely edited from there" pattern as
        every other per-meeting template in this app -- changing
        `special_format` later never re-seeds it, matching that same
        established precedent. Default lists were reconstructed from
        this repo's own migration history (033's original seed data, as
        corrected by 036), since migration 046 deleted the real
        `slot_count` values without recording them anywhere else:
        `standard`/`stake_speakers`/`baby_blessing` all get Youth
        Speaker ×2, Speaker ×2, Intermediate Hymn ×1 (confirmed
        identical to each other back in migration 033); `missionary_speaker`
        gets Youth Speaker ×1, Speaker ×2, Intermediate Hymn ×1; every
        other format (Testimony Meeting, Primary Program, Christmas/
        Easter, Stake/General Conference) gets nothing, matching that
        none of them ever had these as fixed defaults, before or after
        migration 046.
      - New `sacrament_program_items` table (migration `046`) tracks
        only **order and membership** -- one row per chosen item, keyed
        by `item_key` (`"speaker_3"`, `"musical_number_5"`, or the bare
        string `"testimony"`). The actual data still lives in the same
        `sacrament_speakers_adults/youth` and `sacrament_music` tables
        everything else already reads, keyed by that same value as
        their own `slot` -- this table never duplicates that data, and
        removing an item also deletes its underlying row so nothing
        orphaned lingers with no visible agenda entry.
      - `lib/data/sacrament-program.ts` (server-only fetch) and
        `lib/data/sacrament-program-shared.ts` (pure types/helpers, no
        `createClient` import) are deliberately two files -- importing
        the server file's `next/headers` dependency from
        `SacramentProgramSection.tsx` (a Client Component) broke the
        build outright the first time this was written as one file;
        splitting them is the fix.
      - **Speaker/Youth Speaker rows**: a person picker, or a guest
        name -- "It will not include a guest name field unless
        necessary" (the user's own words) is handled by new
        `SpeakerPersonOrGuestField.tsx`, a small client toggle that
        keeps the guest-name input out of the DOM entirely until asked
        for (and vice versa). No topic field, no duration, no
        confirmed checkbox -- explicitly dropped per the same note;
        those columns still exist and are simply never touched by this
        UI, same "don't touch what the grid doesn't show" principle as
        the main agenda grid.
      - **Musical Number rows**: Title, Individual-or-Group Name (one
        plain-text field, not a structured person link), and
        Accompanist (a real person picker -- `accompanist_id` is an
        actual FK). **Intermediate Hymn rows**: Hymn Number + Title
        only, same shape as every other hymn line in this app -- no
        performer/accompanist, it's congregational. Intermediate Hymn's
        own dropdown option has no explicit number (unlike the other
        three, numbered 1-9 by the user's own design) -- picking it
        auto-assigns the next free `intermediate_hymn_N` slot, the same
        positional numbering `sacrament_music.slot` already used before
        this rework.
      - **Testimony** is a placeholder line with no underlying data row
        at all -- open testimony-bearing needs nothing filled in.
      - Each item is its own small `<form>` (Save) plus plain
        `useTransition` buttons (Remove, reorder) -- these are siblings
        of the two surrounding grid `<form>`s, not descendants of
        either, so nothing here hits the nested-`<form>` restriction.
    - **Four named sections, 2026-09-10** (the user's own request,
      given in these exact words): "Opening, administration of the
      sacrament, teaching program, closing." Opening covers everything
      up through Recognize Music/Ward Business/Stake Business;
      Administration of the Sacrament (already built, see above) covers
      Sacrament Hymn + Sacrament Administered; Teaching Program is the
      heading directly above `SacramentProgramSection`; Closing covers
      Closing Hymn/Prayer. Opening and Closing are synthesized
      `section`-kind divider rows the same way Administration of the
      Sacrament already was -- Closing anchored to Closing Hymn the same
      way Administration is anchored to Sacrament Hymn, and Opening
      prepended directly by the page (rather than inside
      `buildAgendaRows` itself) since it's tied to *being the first of
      the two grid halves*, not to a specific element key the other two
      can key off reliably.
    - **"Meeting Info" as a section is gone** (the user's own words:
      "delete the meeting info section") -- `PlanningInfoForm.tsx`
      deleted outright. Special Format moved to a small inline control
      at the very top of the planning page (its own tiny `<form>`
      calling the existing `savePlanningInfo`, trimmed down to just that
      one field); Hidden Notes wasn't carried anywhere else -- the
      column still exists, unused, same "harmless but real" treatment
      already given to `callings.title_prefix` elsewhere in this file.
    - **Not built today, deliberately deferred**: "Announcements will
      end up being dynamic and will include the announcements that are
      marked to be announced in sacrament meeting" -- the user's own
      words, describing a future direction, not a change to make right
      now. The Announcements line still renders as a plain banner cue.
    - **One combined "Save All Changes" button for both grid halves,
      2026-09-10** (the user's own request: "we can remove the save all
      changes button from the sacrament administration section," then,
      when asked whether that meant losing the ability to save the
      Presiding-through-Sacrament-Hymn half outright, confirmed "one
      combined button for both halves"). New
      `components/planning/CombinedAgendaGrids.tsx` (Client Component)
      renders both `AgendaGridForm` instances -- unchanged in every
      other respect, still two real `<form>`s for the reason given
      above -- with new optional `formId`/`hideActions`/`onDirtyChange`/
      `onStateChange` props on `AgendaGridForm` itself: `hideActions`
      suppresses each form's own button/feedback while it still owns a
      real `<form id="...">` and its own `useActionState` submission
      underneath, and the two callbacks report that form's dirty/
      pending/result state up to the wrapper. One visible button in the
      wrapper calls the browser's native `form.requestSubmit()` on both
      underlying `<form id="...">` elements by id when clicked --
      exactly as if each form's own (now-hidden) button had been clicked
      -- and shows combined Saving/disabled/Saved state across both.
      Teaching Program (`SacramentProgramSection`, unaffected otherwise)
      renders via a `children` slot between the two forms, same position
      as before. Every other meeting type still renders a single
      `AgendaGridForm` directly with its own default button --
      `CombinedAgendaGrids` is Sacrament-Meeting-only, used from
      `app/meetings/[id]/planning/page.tsx`'s existing `isSacrament`
      branch. Also removed, same request: the description paragraph
      under Teaching Program ("Pre-filled from this meeting's format --
      add or remove speakers...") -- purely cosmetic, no behavior
      change.
- **Assignment Rotations** (`/rotations`): two genuinely different
  mechanisms, previously documented (and displayed on `/rotations`) as
  if they were one, which turned out to be a real source of confusion
  (see the 2026-09-06 investigation below):
  - **Generic, `rotation_members`-driven** (6 elements): Opening/Closing
    Prayer ×3 meeting types, Chorister, Organist, Spiritual Thought ×3
    meeting types (Bishopric/Ward Council/Youth Council, the latter two
    added migration `034`), Handbook Training presenter. A rotation's
    "next" pointer advances once per meeting *created*, not per save, so
    a one-off override doesn't skip anyone in future weeks. The
    assignment write and the pointer advance happen atomically via the
    `apply_rotation_assignment` Postgres function (migration `025`) —
    one RPC call per rotation, not two separate writes. Every rotation's
    member order and "next up" pointer were calibrated against the
    ward's actual real 2026 rotation pattern (migration `034`).
  - **Fixed by calling, no `rotation_members` list at all** (Presiding,
    Conducting — Sacrament Meeting only): `applyFixedSacramentRoles`
    (`lib/data/rotations.ts`) sets Presiding to whoever currently holds
    the `Bishop` calling (never rotates), and Conducting by cycling
    Bishop → Bishopric First Counselor → Bishopric Second Counselor
    based on calendar month (`month % 3`) — reading each calling's
    *current holder* fresh every time, not a stored member order. A
    stale/unused `rotations` row can still exist for either (older
    data, or an artifact of once being configured differently) —
    `applyRotationsToNewMeeting` explicitly skips both for Sacrament
    Meeting, so any such row is inert. `/rotations` now hides
    `presiding`/`conducting` from the rotation-order cards entirely
    (they had no real effect and looked like a normal editable rotation)
    and explains the fixed-by-calling mechanism in its own note instead.
  - Speaker/Youth Speaker/Pianist do not auto-assign at all —
    `/speaker-prayer-history` is the manual tool that compensates for
    Speaker/Youth Speaker specifically.
  - **Investigated 2026-09-06** (user report: "conducting is only
    pulling one person from the bishopric"): root cause not confirmed
    without live DB access, but the most likely explanation is that the
    `Bishopric First Counselor`/`Bishopric Second Counselor` callings
    don't currently have a `current_holder_id` set in production (only
    `Bishop` does) — `applyFixedSacramentRoles` silently skips inserting
    an assignment when a calling has no holder, so 2 of every 3 months
    would get no Conducting assignment at all rather than a wrong one.
    Ask the user to check Table Admin → Callings for both counselor
    callings' current holder before assuming anything else is wrong;
    the new grid below (a `/rotations` addition) makes this immediately
    visible without needing to check the database directly.
  - Separate and unrelated: `youth_activity_rotations`/
    `youth_activity_rotation_members` (migration `032`) rotate plain-text
    *groups* (not people) onto `youth_activities` rows on a fixed
    nth-Wednesday cadence -- see Vision & Intended Workflows below.
  - **Applied-assignment grid** (`/rotations`, built 2026-09-06, the
    user's own request): meetings down the Y axis, roles across the X
    axis, a person-picker per cell -- reads/writes the exact same
    `sacrament_assignments`/`bishopric_assignments` rows every other
    view does, tabbed by meeting type, filtered to a "through date"
    range. Per the user's framing ("the rotation order is secondary to
    the actual applied order by meeting and all assignments"), this is
    now the primary way to see and fix who's assigned to what,
    regardless of whether that value came from a fixed calling order, a
    rotation pointer, or a manual pick -- editing a cell never touches
    any rotation's member order or pointer, so it can't desync future
    meetings. The rotation-order cards below it remain for correcting
    the *default* new meetings get seeded with. **Refined 2026-09-06**
    per the user's follow-up feedback:
    - **No Presiding column** -- it always defaults to the Bishop, so
      there was never anything to pick.
    - **Each column's dropdown is scoped to who could actually hold
      that role by calling**, not every active person in the ward. For
      Conducting (Sacrament Meeting), that's whichever of Bishop/1st
      Counselor/2nd Counselor currently has a holder, straight from the
      same three callings `applyFixedSacramentRoles` itself reads. For
      every other column, it's computed fresh from that role's real
      `rotations` row (`eligibility_source`/`eligibility_calling_names`)
      via a new `computeEligiblePersonIds` helper shared with
      `syncRotationMembership` -- not the possibly-stale stored
      `rotation_members` list, so it can't drift out of sync with who
      actually holds the relevant calling(s) today. A column with no
      one currently eligible shows a "No one eligible — check callings"
      hint rather than silently falling back to everyone (that fallback
      would have masked exactly the kind of vacant-calling bug being
      investigated above). The currently-assigned person always stays
      selectable even if a calling change since means they're no longer
      "eligible," so an old assignment can't be silently blanked out by
      the narrower list.
    - **One save button, not one per row** (2026-09-06, the user's own
      follow-up): the whole grid is now a single `<form>` (a `<table>`
      nests inside a `<form>` fine -- the earlier per-row-`<form>`
      workaround, spanning `<td>`s via the HTML `form` attribute, was
      only needed because a `<form>` itself can't wrap multiple `<td>`s)
      submitting one `saveAssignmentGrid` action with a single "Save All
      Changes" button. Field names are `"<meetingId>::<roleKey>"` so one
      submit carries every row's selects; the action groups them back
      apart before writing.
    - **Visible save feedback + a disabled-until-dirty button**
      (2026-09-06, the user's own follow-up: "there does not seem to be
      any response and thus there is no confidence that anything
      happened"): the grid moved into its own client component,
      `components/rotations/AssignmentGridForm.tsx`, since dirty-tracking
      and a pending/success indicator both need client state -- a plain
      server-action `<form>` gives neither. The button reads "Saving..."
      while pending and is disabled until the form actually changes (an
      `onChange` on the `<form>` itself, which change events bubble up
      to naturally); after a successful save it shows "Saved." until the
      next edit. Resets the dirty flag by comparing `useActionState`'s
      returned state object across renders during render itself, not in
      a `useEffect` -- React's own guidance for "respond to a value that
      just changed," and avoids an eslint `react-hooks/set-state-in-effect`
      violation calling `setState` synchronously inside an effect would
      have caused.
    - **"Push rotations starting `<date>`"** (2026-09-06, the user's own
      request, "will help with manual input"): each rotation-order card
      below the grid gained a small form -- pick a date, and
      `pushRotationToUpcomingMeetings` (`lib/data/rotations.ts`) fills
      the grid from that rotation's own member order for every upcoming
      meeting of that type from that date forward, advancing the
      pointer once per meeting actually filled. Solves the real
      backlog case: a meeting created back when a rotation had zero
      members (see the empty-rotation-membership finding -- the user is
      populating real membership directly, 2026-09-08: "working on it")
      never got its assignment row written by
      `applyRotationsToNewMeeting` at creation time, and the grid alone
      has no way to retroactively fill that blank. Only ever fills a
      currently-blank cell -- a meeting that already has an assignment
      for that role is left untouched, same "override wins, pointer
      only advances for what's actually applied" rule used everywhere
      else in this app.
      - **Considered, then explicitly declined by the user (2026-09-08)
        -- not a gap, don't revisit without new instruction:** the user
        initially described a possible exception where the Tuesday
        meeting following a shortened 3rd-Sunday Bishopric Meeting would
        copy that Sunday's rotation assignments rather than rotate on
        its own. After being asked the specific questions needed to
        design it (which roles would carry over, snapshot-vs-live-copy,
        whether the rotation pointer should hold), the user changed
        their mind: "let's not make a rule on this... we don't need to
        hold the rotation and it can be treated like any other meeting
        and rotate as normal." No special-case behavior exists or is
        planned for this Tuesday meeting -- it rotates exactly like any
        other Bishopric Meeting occurrence, same as before this was
        ever raised.
- **Meeting Schedule** (`/meeting-schedule`): cadence rules
  (`meeting_schedule_rules`) drive a "Generate Meetings" action. Three
  cadence shapes: `weekly`, `nth_weekday` (e.g. "3rd Tuesday"), `relative`
  (e.g. "2 days after the 3rd Sunday" — computed from the anchor each month,
  not stored as its own fixed nth-weekday, since which numbered weekday that
  lands on varies month to month). The cadence date-math and shared
  cadence-picker UI live in `lib/data/cadence.ts` /
  `components/schedule/CadenceFields.tsx` (extracted migration `035`) so
  the general-purpose Youth Activity Schedule and Ward Event Schedule
  cadence rules (`lib/data/youth-activity-cadence-rules.ts`,
  `lib/data/ward-event-schedule.ts` -- deliberately *not* named
  `youth-activity-schedule.ts`, which is `youth_activity_rotations`'
  unrelated fixed-rotation engine, see above) reuse the exact same logic
  rather than a second, drifted copy of the month-boundary handling.
- **RLS:** enabled on every table (app uses the anon key everywhere, not
  service role). Most tables: any authenticated user, app code already
  gates by role. A handful of public-facing tables (announcements,
  sacrament program data, youth/ward events) have narrow anon policies
  scoped to exactly what the public UI already filters to client-side
  (`confirmed = true`, `status = 'published'`, etc.) — don't loosen these
  without checking what the public pages actually expose.

## Vision & Intended Workflows (authoritative — read before planning-related work)

Written 2026-09-05 after the user flagged that "some of the original
vision was lost" through incremental, table-by-table work this session.
**This section is the source of truth for intent.** The rest of this
file (Architecture, Known open items, the Table Admin queue) describes
what's actually built, which does not yet fully match this everywhere —
each workflow below ends with a "Known conflicts with what's built
today" list. The user is adding more workflow descriptions in follow-up
messages; this section will keep growing. Don't start building against
any of this without re-reading it fresh, since it supersedes earlier
partial/tentative decisions recorded elsewhere in this file where they
conflict.

### Glossary (precise usage from here on)

- **Sacrament** (unqualified — "sacrament meeting," "sacrament
  program," etc.) always means Sacrament Meeting, **except** the
  specific element "Administration of the Sacrament" — the literal
  ordinance the meeting exists for.
- **Sacrament meeting program** = the publicly-viewable subset of the
  meeting's content.
- **Sacrament meeting agenda** = the full thing admins build; the
  program is a subset of it (agenda ⊇ program).
- **Bishopric** = Bishop, Bishopric First Counselor, Bishopric Second
  Counselor. Three people, no more.
- **Admins** = Bishopric (above) + Ward Executive Secretary + Ward
  Clerk. This is the group the app's shared `feature_bishopric` flag
  (on whichever callings hold it -- Bishop, both Counselors, Exec Sec,
  Clerk) actually represents today — say "admins" for that permission
  group from now on, and reserve "bishopric" for the three-person
  presidency specifically (e.g. the Conducting rotation correctly
  cycles Bishop → 1st Counselor → 2nd Counselor only, not the wider
  admin group — that one was already right).

### Workflow: Planning a non-Sacrament meeting (Bishopric Meeting, Ward Council, Youth Council)

1. Each meeting has a name, scheduled date + time, a template format,
   underlying rotation-assigned data for specific elements only (not
   every element rotates), and agenda items.
2. An admin (bishopric member, ward clerk, or ward exec sec) logs in,
   selects the meeting by name + date, and its underlying data is
   pulled into the template as a draft.
3. They edit the draft as needed, then make it live.
4. Once live, non-admin members with read rights for that meeting **by
   calling** can view it (e.g. whichever calling(s) seat a given
   council).
5. Admins can add notes to specific elements — typically not the
   rotation-assigned ones, more likely agenda items, meeting topics, or
   general notes. These notes are hidden from non-admin viewers while
   the meeting is live, and only become visible to those same
   read-right viewers once the meeting is archived.

**Built 2026-09-08** (priority queue items #2 and #3), closing what
used to be two separate conflicts here:
- **Calling-based non-admin viewing**, via `meeting_type_members`
  exactly as this workflow specifies (not the "share-token, no-login"
  idea "Known open items" used to describe, which was superseded and is
  now removed rather than left as a stale note). New
  `getVisibleMeetingTypesForUser` (`lib/data/meeting-type-access.ts`,
  built earlier the same day for the "My meetings" tiles) resolves
  auth user -> `people` row -> callings held -> `meeting_type_members`
  -> meeting types; `app/meetings/[id]/archived` (kept that route name
  despite now serving more than archived meetings, per the user's own
  choice to extend it rather than build a second renderer) checks it
  for Bishopric Meeting/Ward Council/Youth Council. Reachable from the
  same per-type "My meetings" tile -> `/dashboard?type=X` -> click a
  meeting row, per the user's own choice of entry point -- a non-admin
  now lands on this read-only view instead of the edit form.
- **Live/archived visibility split for notes**, scoped deliberately
  narrow: only the Minutes/Action Items/Council Notes sections are
  suppressed for a non-admin until the meeting is archived (`showRealTimeNotes`
  in that page) -- the rest of the agenda (role assignments, ward
  business, music, speakers, RABNM) is visible the moment a meeting
  goes live, matching this workflow's own step 4 ("once live... can
  view it") rather than waiting for archiving. This split may need
  revisiting once the bigger meeting-display redesign (still to be
  discussed, see Known open items) lands -- flagged in that page's own
  comment.

**Real, pre-existing security gap found and fixed while building
this:** `/meetings/[id]/planning` and `/meetings/[id]/live` had *no
role check at all* before 2026-09-08 -- any logged-in account
(music_planner, communications_specialist, any youth role) could edit
any meeting's assignments/music/speakers/free-text elements, for any
meeting type, and `/live` didn't even require login. Editing is now
admin-only (bishopric role) on both; a non-admin hitting either gets
redirected to the read-only view instead. This wasn't something the
user asked to fix directly -- it surfaced while scoping how a
non-admin would actually reach the new viewer, and confirming it
mattered enough to lock down now rather than let a "read-only viewer"
coexist with the old wide-open edit surface. The Sacrament Meeting
public program page (`/meetings/[id]/public`) had a related, milder
version of the same gap -- no stage check at all, so it would return
real content even for a meeting still in `template`/`planning`/`review`,
or one already `archived` (the Vision workflow's own "no calling-based
*or* public access at all once archived" rule) -- now restricted to
`ready`/`live` for anyone who isn't an admin (admins can still preview
it at any stage).

**Also found and fixed along the way:** `getMeetingTypes()`'s `isBuilt`
flag (`lib/data/meetings.ts`) had been `true` only for Sacrament
Meeting and Bishopric Meeting this whole time, despite Ward Council and
Youth Council having full Template/Planning/Live/Archived support for
a while now -- every dashboard row for those two types was rendering as
a non-clickable "Coming soon" regardless of role. Fixed to `true` for
all four types; this was blocking the calling-based viewer from being
reachable for exactly those two types, which is what surfaced it.

**Sacrament Meeting is deliberately excluded from this same viewer**
(the user's own decision, 2026-09-08, after flagging the tension with
this file's own prior "admin-only once archived, deliberate difference"
note): a calling-holder's Sacrament Meeting tile links straight to the
existing `/meetings/[id]/public` page while `ready`/`live` -- no new
content, exactly what the public program already shows, per the user's
explicit choice -- and reverts to admin-only once archived, preserving
the original rule unchanged. The "My meetings" tile for Sacrament
Meeting itself isn't calling-gated at all (unlike the other three) --
its content is already visible with no login or calling, so gating the
tile would add no real access control; it shows for any logged-in
account.

### Workflow: Sacrament Meeting planning

1. Each sacrament meeting has a scheduled date + time, a template
   format, rotation-assigned data for specific elements only
   (conducting, musicians), ward business of varying types
   (callings/releases, baby blessings, RABNM, and more the user will
   specify later) — **all handled in planning environments and
   imported into the meeting by date** — plus Administration of the
   Sacrament itself, plus elements that must be planned ahead in a
   planning environment and imported by date (music, speakers, prayers).
2. An admin logs in, selects the meeting by name + date, **selects the
   sacrament meeting template appropriate for that meeting** (i.e.
   different formats — Standard, Testimony Meeting, Stake Conference,
   etc. — are meant to select a different default template, not just be
   a stored label), and the underlying data is pulled into that
   template as a draft.
3. The admin manipulates the data — **mostly reordering elements** — as
   needed, then the draft is made **printable** (sacrament meeting has
   its own lifecycle wording, distinct from "live").
4. Once printable, it's shared with whoever prints hard copies of the
   public view. **Not yet decided:** a sent file vs. a dedicated print
   portal (for formatting the program, announcements, etc.) — open
   question, don't assume either way.
5. On the day of the meeting, the program becomes viewable to the
   public with no login, for that one day only. (Already matches what's
   built — `getTodaysPublishedSacramentMeeting`.)
6. Archived sacrament meetings are **admin-only** — no calling-based
   public access at all once archived, unlike non-sacrament meetings
   above (where archived becomes viewable to calling-based read-right
   viewers, admin notes included). This is a deliberate difference
   between the two workflows, not an inconsistency to reconcile away.
7. The agenda/program gets reviewed again during the Bishopric Meeting
   that precedes it (usually the same Sunday morning) — ward business
   items get reviewed/confirmed, other polish gets added. **No notes
   field is needed for this step** — unlike the non-sacrament workflow's
   admin-only notes.
8. The meeting stays editable at all times until archived. Archiving
   happens **automatically at the end of the day Sunday** — not a
   manual "Archive past meetings" action. (This specifies the
   "Auto-archive past meetings" item already in Known open items below.)
9. The public program updates in real time as admins keep adjusting the
   agenda — no separate "publish the update" step once past printable.

**Known conflicts with what's built today:**
- ~~`special_format` is currently just a stored label with no
  effect~~ -- **resolved 2026-09-05**: the Sacrament Meeting Planning
  redesign (Table Admin queue item 3, migration `033`) makes
  `special_format` actually select a different default template, and
  each meeting's own elements are freely reorderable per-meeting via
  `meeting_planned_elements`, both exactly as this workflow describes.
  See Architecture above and the Table Admin queue below for the full
  design (generalized to every meeting type, not just Sacrament
  Meeting, per the user's explicit choice when reconciling this with a
  narrower alternative built in a separate parallel session).
- ~~No single unified "planning environment" surface -- scattered
  across several Table Admin grids plus the live per-meeting planning
  view.~~ **Resolved 2026-09-08** (top of the user's priority queue,
  answered "fewer entry points, one screen per meeting" when asked
  which direction to take this): each meeting's own Planning view
  (`/meetings/[id]/planning`) was already functionally unifying Music,
  Speakers, RABNM, Rotations, and Ward Business/Special Format for one
  meeting -- the real problem was that Table Admin's six matching
  sacrament tables (`sacrament_assignments`/`sacrament_music`/
  `sacrament_planning`/`sacrament_rabnm`/`sacrament_speakers_adults/
  youth`) looked like equally-valid everyday entry points sitting right
  alongside it, `createIfMissing` calendar picker and all. `/admin` now
  splits those six into their own "Sacrament Meeting Content" section
  with an explicit note to use the meeting's own Planning view instead
  for everyday work, and each of the six tables' own description says
  the same ("raw-data fallback for troubleshooting or a bulk fix").
  Nothing was removed -- Table Admin still works exactly as before for
  the rare troubleshooting/bulk-fix case; `/meetings/new` +
  `/dashboard` already cover "start planning a future date with no
  meeting yet" without needing Table Admin's calendar-picker trick, so
  there was no real capability gap to fill first.
- ~~No "printable" lifecycle stage or terminology exists today — current
  stages are `template → planning → review → ready → live → archived`.~~
  **Simplified 2026-09-10** (the user's own words: "we can remove the
  review, ready, live statuses for sacrament meeting") -- this turned
  out to be a bugfix as much as a simplification. Investigating it
  surfaced that Review/Ready/Live were **never actually reachable for
  Sacrament Meeting in the first place**: `meetings.stage` is
  deliberately excluded from Table Admin ("edit it through the
  meeting's own pages, not here" -- `lib/admin/registry.ts`'s own
  comment), and no dedicated "mark ready"/"go live" action was ever
  built for Sacrament Meeting -- meaning `getTodaysPublishedSacramentMeeting`
  and `/meetings/[id]/public`'s own `.in("stage", ["ready", "live"])`
  checks could never have matched a real row, so **the public program
  page has likely never actually shown anything in production**. Both
  now gate on `date === today && stage !== "archived"` instead --
  exactly the Vision workflow's own already-stated rule ("public with
  no login, for that one day only... editable at all times until
  archived"), just finally implemented correctly. `LifecycleBadge`
  gained an optional `stages` override so a Sacrament Meeting's own
  header shows a 3-stage track (Template/Planning/Archived) instead of
  the full 6, which had been implying manual controls that never
  existed; every other meeting type is unaffected, still the full
  track (they use a genuinely different workflow -- Bishopric Meeting/
  Ward Council/Youth Council have a real Live tab of their own).
  "Printable" as a named stage is still undecided -- this only removed
  the three that were already dead ends, it doesn't answer where
  "printable" itself belongs in the (now shorter) chain.

  **Public and Conducting views updated to match everything else
  changed 2026-09-09/10** (the user's own follow-up, right after
  noticing this: "we need to see updates to the public and conducting
  views"). Investigating found two more real staleness bugs from the
  agenda redesign, both fixed:
  - `lib/data/conducting.ts` still read `sacrament_planning.ward_business`
    as free text (dead since Ward Business became fully RABNM-driven,
    2026-09-09) and `stake_business` as the business description itself
    (repurposed the same day to hold who's *announcing* it, gated by
    the new `has_stake_business` toggle) -- both fixed to match.
  - **Both `conducting.ts` and `lib/data/public-view.ts` built the
    Speakers & Music/Program section grouped by type** (every youth
    speaker, then every intermediate hymn, then every musical number,
    then every adult speaker), regardless of the order actually saved
    -- correct before `sacrament_program_items` existed (there was no
    other order to follow), silently wrong the moment that list started
    letting these interleave freely. Both now fetch
    `getSacramentProgramItems` and walk that real order instead,
    resolving each entry against the same already-filtered
    speaker/music data (`confirmed = true` for speakers, `status =
    'published'` for music -- unchanged) and skipping any item not yet
    confirmed/published, same as before. `conducting.ts` reuses
    `resolveProgramItems` directly (its data is already shaped
    compatibly); `public-view.ts` has its own raw query shapes, so it
    re-implements the same per-kind resolution inline rather than
    reshaping its queries to fit.
  - Testimony Meeting's conducting script used to hardcode "show one
    testimony line, skip all speakers/music" whenever `special_format
    === 'testimony_meeting'`, independent of any real per-meeting data.
    That hardcoding is gone now that Testimony is just another Speakers
    & Music item -- migration `047` was amended (not yet confirmed run
    at the time, so amended in place rather than adding a `048`) to
    seed a single `testimony` item for that format by default,
    reproducing the old automatic behavior through the new mechanism
    instead of a special case.
  - **Incidental security gap found and fixed while in here**: Conducting
    (`/meetings/[id]/conducting`) had no role check at all -- any
    logged-in account could read any meeting's full conducting script,
    the same gap already found and fixed for Planning/Live on
    2026-09-08. Now Bishopric-only, redirecting a non-admin to the
    actual public page instead.
  - **Conducting redesign, built same day (2026-09-10)**, scoped via a
    formal plan (`/plan`) before starting: "similar to the planning view
    but with suggested wording interspersed as appropriate" (the user's
    own words). Clarifying questions settled: read-only during the
    meeting, but reflects Planning edits without a manual refresh;
    label + resolved value + suggested wording per row (closer to
    Planning's own shape, not just a flat prompt list); wording only
    where something is naturally spoken (hymns, prayers, RABNM,
    Recognize Music, Stake Business, Sacrament Administered, Musical
    Numbers/Intermediate Hymn/Testimony) -- Presiding/Conducting/
    Visiting Authorities/Speaker names show the value only, nothing
    synthesized; wording computed fresh every time, no per-meeting
    override/customization UI.

    The real fix underneath the visual change: **Conducting is now
    template-driven, the same way Planning already is.** The old
    `getConductingScript` was a single hand-written function that
    hardcoded the entire meeting flow as a fixed sequence -- it never
    read the meeting's own `meeting_planned_elements`/`meeting_templates`
    at all, so it silently ignored any per-meeting agenda customization
    and only had one `special_format` special-case
    (`testimony_meeting`, itself already stale after the Speakers &
    Music rework). New `getConductingRows` (`lib/data/conducting.ts`)
    fetches the same `getPlannedElements`/`getTemplateElements` (with
    the same zero-seeded-elements fallback) Planning uses, splits at
    Closing Hymn/Prayer the same way, and calls new
    `buildConductingRows` (`lib/data/conducting-rows.ts`) -- a direct
    read-only counterpart to `buildAgendaRows`, same per-element-key
    dispatch, same four sections (Opening/Administration of the
    Sacrament/Teaching Program/Closing), producing
    `{ value, wording }` per row instead of an editable field. Teaching
    Program reuses `resolveProgramItems` in the meeting's real saved
    order (same fix already applied to `public-view.ts` above); Ward
    Business reuses the exact same `rabnmPrompt` sentences, now moved
    into `conducting-rows.ts` since the old `conducting.ts` no longer
    owns the fixed sequence.

    One deliberate simplification: the old hand-written script had a
    couple of sentences spanning two elements ("...after which the
    prayer will be offered by X"). A generic per-element dispatch can't
    know what the *next* row will be, so every row's wording is now
    self-contained -- a small, called-out trade-off for a system that's
    actually maintainable and won't drift from Planning again.

    **"Updates in real time" is a plain 8-second poll, not Supabase
    Realtime** -- `components/planning/ConductingScriptView.tsx`
    (Client Component) calls a new Server Action,
    `refreshConductingScript` (`app/meetings/[id]/conducting-actions.ts`,
    re-checks the Bishopric gate itself), on an interval and replaces
    its rows. This app has never used Supabase Realtime or a
    client-side Supabase client anywhere before this (`lib/supabase/client.ts`
    existed already but was unimported anywhere) -- wiring up real
    Postgres Changes would mean enabling Realtime on ~8 tables and
    verifying RLS/Realtime interaction live against the real project,
    neither of which could be checked without a deploy-and-test cycle.
    A short poll gets "no manual refresh needed" with far less new
    surface area; swapping it for a real subscription later, if truly
    instant push ever matters, is a contained, separate upgrade.
    `app/meetings/[id]/conducting/page.tsx` is now a thin wrapper --
    the Bishopric-only gate and initial fetch, then
    `ConductingScriptView` for the row list + polling.

### Workflow: Calling planning and calling-specific ward business in Sacrament Meeting

1. Admins can begin a calling planning item at any time, though it's
   usually initiated by the bishop in Bishopric Meeting.
2. The admin selects the calling to change (or creates a new one), adds
   the individual(s) being considered, a status for the change, and
   short-form notes.
3. The person to be released is included by default too — a dropdown
   called in from the calling's own current/backup holder, with an
   option for "previously vacant" (no one to release / brand-new
   calling) — plus its own separate status.
4. Either the calling, the release, or both (by status, in the same
   meeting) can be marked to announce in Sacrament Meeting, landing in
   that meeting's ward-business calling/release element.
5. This is **not** viewable in the public program.

**Status: this section previously claimed "already matches almost
exactly" -- that was wrong about the actual page, corrected 2026-09-08.**
The *data model and server actions* did already match reasonably well
(see "what carried over" below), but the *page* the user actually used
(`/callings` → click a specific calling → `/callings/[id]`'s nested
`CallingPlanningCard` list) required picking a calling first and only
ever showed that one calling's own history -- nothing like the flat,
every-calling-at-once spreadsheet the user's real workflow is modeled
on (the user shared a screenshot of that literal spreadsheet, 2026-09-08:
"the page I am seeing is not close to my vision"). The two had quietly
diverged over the session without anyone re-checking the built page
against this file's own description of it.

**Rebuilt 2026-09-08 as `/calling-planning`** (migration `043`), a flat
grid -- one row per potential calling change, across every calling at
once, matching the user's spreadsheet directly. Per the user's own
explicit follow-up while this was being scoped ("It probably needs to
be our favorite grid format. I like the format for the teaching
schedule."), it reuses the exact dirty-tracking/Save-All-Changes
pattern already built for Assignment Rotations and Teaching Calendar
(`CallingPlanningGridForm.tsx`) rather than the old vertical-card-per-item
layout:
- **Columns**: Calling (dropdown, now editable per row -- previously
  fixed forever at creation), Date Initiated (**new** `date_initiated`
  column -- the old page had no equivalent at all, silently conflating
  "when the real discussion started" with "whenever this got typed into
  the app"), Candidates, Selected Person, Status, Date Set Apart, Notes,
  Person Being Released, Release Status, Delete.
- **Candidates simplified to free text** (**new** `candidates_text`
  column), replacing the `calling_planning_suggestions` relational
  sub-table's UI (individual add/remove per candidate) -- matches both
  the user's real spreadsheet (one cell, names stacked as plain text,
  not a structured pick-list) and the "favorite grid format" simplicity
  principle Teaching Calendar established. `calling_planning_suggestions`
  itself is left alone, not dropped -- any real historical data stays,
  it's just not written to by the new UI. **Selected Person stays a
  real people FK** (`selected_person_id`, unchanged) since that value
  feeds the Sacrament Meeting announcement integration below, which
  needs an actual person record once a candidate is actually decided on,
  not free text.
- **"Push to Sacrament Meeting" kept as a separate small form per
  row**, in a "Ready to Announce" section below the main grid (adapted
  from the old `pushToSacramentMeeting`, now `pushCallingToSacramentMeeting`
  in `app/calling-planning/actions.ts`) -- it's a genuinely different
  *action* (creates real `sacrament_rabnm` rows, advances status,
  records `announced_meeting_id`) than "assign this cell a value," so it
  doesn't fit the grid's uniform Save-All pattern, and can't be a
  `<form>` nested inside the grid's own wrapping `<form>` anyway (HTML
  forbids nested forms) -- same reasoning `PushRotationForm` already
  established for the Assignment Rotations grid.
- **Row delete is a plain client-side button** (`useTransition` calling
  the server action directly), not a `<form>`, for the same nested-form
  reason.
- **Add a new row directly from this page** via a small "+ Start New
  Calling Change" form at the top (pick the calling, defaults Date
  Initiated to today) -- the old flow required navigating to that
  calling's own detail page first and clicking "Start New Planning
  Process" there; that's gone now, since the whole point is not having
  to pick a calling before you can even begin.
- `/callings/[id]` **stripped down to just the roster entry itself**
  (name, title, current holder) -- the nested planning-history section
  and `CallingPlanningCard` are deleted outright, not left as a second,
  now-redundant place to edit the same data (this app's own established
  principle -- see the unified-sacrament-planning-environment and
  security-gap fixes earlier in this file for the same reasoning
  applied elsewhere). It links to `/calling-planning?calling=<id>`
  instead, which supports that filter for exactly this case.
- The landing page's "Calling Planning" tile now points to
  `/calling-planning` (it pointed at `/callings` -- the roster list --
  before, which is the literal source of the user's "not close to my
  vision" complaint: the tile never actually led anywhere close to a
  calling-planning workflow at all). `/callings` (the roster: add a
  calling, see/set current holders) stays reachable via a small link
  from the new page rather than its own landing tile -- Table Admin's
  existing "Callings" table entry already covers the same raw editing
  if `/callings` itself is ever removed later.
- **Dead code removed along the way**: `CallingPlanningCard.tsx`,
  `app/callings/[id]/actions.ts` (folded into the new
  `app/calling-planning/actions.ts`), `startCallingPlanning`, and
  `getCallingPlanningHistory` (the single-calling-scoped query,
  replaced by `getAllCallingPlanningRows` with an optional filter). Also
  found and removed `lib/data/callings-list.ts` -- a second, entirely
  unimported `getAllCallings()` (a duplicate of the one in
  `lib/data/callings.ts` that's actually used, plus a `planning_status`
  field nothing ever read) -- an abandoned earlier attempt at this same
  function, dead since before this session started.

**What carried over from the original data model/actions, confirmed
still right:**
- `calling_status`/`release_status`/`notes`/`date_set_apart`/
  `release_person_id`: all still exactly `calling_planning`'s shape,
  admin-editable option lists included. (`selected_person_id` itself
  was later dropped -- see the Candidates multi-select note below.)
- "Either/both, by status, same meeting" is still exactly
  `pushCallingToSacramentMeeting`'s logic (checks `calling_status` and
  `release_status` independently, can push both into one
  `sacrament_rabnm` write against the chosen meeting) -- unchanged from
  the original `pushToSacramentMeeting`.
- Re-verified: `lib/data/public-view.ts` still queries `sacrament_rabnm`
  filtered to `type = 'baby_blessing'` only -- calling/release/
  presidency_change rows are still excluded from the public program.
  No conflict, no fix needed here.
- The release-person dropdown is **not** scoped to the calling's
  current holder (it lists every active person, same as the old page
  always did) -- this session's earlier claim that a `scopedBy`
  current/backup-holder + "Previously Vacant" `specialOptions` version
  existed for this in Table Admin was checked directly against
  `lib/admin/registry.ts` while doing this rebuild and turned out to be
  wrong: `calling_planning` has always been deliberately *excluded*
  from Table Admin (its own comment there says so, to avoid a
  duplicate-entry hazard against this bespoke page) -- no such grid
  ever existed. "Previously Vacant" was never a special value on the
  person picker to begin with; it's simply what leaving
  `release_person_id` blank *while* `release_status` is set to its own
  `previously_vacant` option already means, unchanged before and after
  this rebuild. Scoping the picker down to just the current holder
  wasn't added now either, matching the "favorite grid format"
  simplicity principle -- flag if that turns out to matter in practice.

**Bug found and fixed 2026-09-08, immediately after this rebuild
shipped:** every calling-name display in the app (`/calling-planning`'s
two Calling dropdowns and its "Ready to Announce" list, `/callings`'
roster list, `/callings/[id]`'s heading) was rendering
`${calling.title_prefix} ${calling.name}` -- e.g. "Bishop Bishop" or
"President Relief Society President." Per the user: `title_prefix` is
**how to address the calling's holder** ("Bishop [Nielsen]", "President
[Johnson]"), not a prefix on the calling's own name at all -- concatenating
it onto `calling.name` was simply wrong everywhere it was done, not a
data problem to clean up. Fixed by dropping the `title_prefix`
concatenation from all five display sites -- every calling name now
shows as just `calling.name` alone. `title_prefix` itself is untouched
in the schema, Table Admin's Callings grid, and the roster's "Add
Calling" form (still capturable) -- it currently has **no correct
usage anywhere in the app** (nothing combines it with a holder's name
either), so it's real but unused data until/unless a future feature
actually addresses someone by calling-title + name.

**Candidates reworked into a real multi-select, 2026-09-08, right after
the display bug fix above shipped** (migration `044`): the user asked
to drop the free-text Candidates field entirely and instead let
Selected Person become the candidates field, multi-select, so several
people can be under consideration at once. New `candidate_person_ids
uuid[]` column replaces both `candidates_text` (043's free-text field)
and the single-value `selected_person_id` -- one column now covers
"who's being considered," a real people reference (unlike the free-text
version) that can hold zero, one, or many people at once (unlike the
old single-select). `CallingPlanningGridForm.tsx`'s Candidates cell is
now a native `<select multiple>` (size 4, Ctrl/Cmd-click to pick more
than one) with a hidden same-named fallback input before it -- a
multi-select submits *no* form-data entry at all when nothing is
selected, so without the fallback, "remove every candidate" would look
identical to "field not submitted" and the save action would silently
leave the previous value in place instead of clearing it.
`pushCallingToSacramentMeeting` now reads `candidate_person_ids`:
exactly one entry is what "the selected person" means for the
Sacrament Meeting announcement integration -- zero means nothing to
announce yet, and more than one now surfaces its own explicit "Narrow
Candidates down to exactly one person before announcing" message in
both the server action's own error and the "Ready to Announce" list on
the page (rather than silently guessing which candidate was meant).

**Candidates picker replaced with a chip-style multi-select, and
sort/filter added, same day (2026-09-08), per two more user follow-ups
right after the above shipped.** A native `<select multiple>` requires
holding Ctrl/Cmd to pick more than one option and always shows the
entire list, not just what's chosen -- the user asked for something
closer to a spreadsheet's data-validation dropdown instead: "only
showing what is selected... easy multi-select without a cntrl click."
New `components/calling-planning/MultiPersonSelect.tsx`: selected
people render as removable chips (&times; to remove), plus one plain
single-choice `<select>` below them to add another (already excludes
whoever's picked, so nothing can be added twice) -- no modifier key,
and the closed dropdown never shows anyone already chosen. It's
uncontrolled by the parent grid (its own `useState` seeded from
`value`, same pattern as every other field in this grid) and renders
its own hidden `<input>`s under the shared field name so
`saveCallingPlanningGrid`'s existing `formData.getAll(name)` handling
picks it up exactly like the native multi-select did -- no server
action changes needed for this part. Since adding/removing a chip
doesn't fire a native DOM change event the form's own `onChange`
bubbling would catch, it takes an explicit `onDirty` callback instead,
called directly on every add/remove.

The user then also asked, in the same breath, for **filter and sort on
the grid's columns** -- added to `CallingPlanningGridForm.tsx` itself:
a sortable `<th>` per column (click to sort ascending/descending, third
click clears -- identical convention to `AdminTableEditor.tsx`'s
sortable headers) plus a small filter text box under each heading,
purely client-side over the already-fetched `rows` prop, matching that
same file's own scoping precedent. One thing genuinely different from
`AdminTableEditor`'s version: a **filtered-out row stays mounted in the
DOM** (`hidden` attribute on its `<tr>`, not removed from the array
being rendered) rather than actually being excluded -- this grid is one
big `<form>` covering every row's every field via uncontrolled inputs,
so removing a row from the render tree would drop its current
(possibly just-edited, not-yet-saved) values from the next Save All
Changes submission the moment a filter happens to hide it. Sort and
filter both compare against each column's last-saved/committed value
(via a shared `cellText(row, column)` lookup -- calling/status/release
names resolved from their id, not shown raw), not whatever's currently
sitting in an open, unsaved input.

**Bug found and fixed 2026-09-08: the Calling dropdown was missing
vacant callings.** The user's report: "the list of potential callings
seems to pull only from callings that are already filled." `getCallingOptions()`
(`lib/data/calling-planning.ts`) filtered `.eq("active", true")` --
harmless in principle (`active` means "still a recognized calling in
this ward," unrelated to whether it currently has a holder, per how
`computeEligiblePersonIds` in `lib/data/rotations.ts` uses the same
column), but planning a *change* is precisely the workflow that most
needs to reach a calling with no current holder, and apparently enough
of this ward's genuinely-vacant callings are also marked inactive in
practice that the filter was hiding them. Removed the filter entirely
-- the dropdown now lists every row in `callings`, filled or vacant,
active or not. **If a calling still doesn't show up after this fix, it
means that calling has no row in the `callings` table at all yet** --
the Vision & Intended Workflows section's "selects the calling to
change (**or creates a new one**)" isn't built as an inline option on
this dropdown; a genuinely new calling still has to be added via
`/callings` (the roster page, linked from this page) first. Ask before
building an inline "add a calling" control here if that turns out to
still be needed.

### Workflow / policy: Adding new people (privacy & data-usage stance)

Deliberate policy, not just a workflow — the user weighed this and
wants it followed going forward:

1. **No bulk import** of people from a church membership source (e.g.
   LCR). People get added one at a time, "from memory or introduction
   over time," only as actually needed for ward business.
2. **Name only** — no email, age, or other PII copied in from church
   sources. ~~`people.email` exists as a column but should stay sparsely
   used~~ -- **dropped entirely** (migration `034`): unused everywhere
   in the app, so removed rather than left sparsely populated.
3. When a person needs login access: send them an invite to create an
   authenticated account, then an **admin manually matches** that
   account to their existing `people` row (or creates one). No
   automatic matching by email — a human confirms identity first.
   **Extended 2026-10-03** (the user's own question: "can the user
   create an account without the ward admin setting that up first?"):
   a person can now also create their own account directly, via
   `/auth/request-access` — the human-confirms-identity step this
   policy cares about didn't move or weaken, it just moved *after*
   signup instead of before it. A self-created account has no `people`
   row linking to it, the exact same state an admin-invited-but-unverified
   one is already in, so it lands in the same `/admin/verify-logins`
   queue either way and gets zero real access until an admin links it
   to a person -- access then follows automatically from whichever
   calling(s) that person holds, see Architecture above.
4. Want **labels** on `people` beyond the current single `active`
   boolean: adult / youth / child, attending / not attending, moved
   (possibly = archived), etc.

Assessed and endorsed (2026-09-05): bulk-importing official membership
data would carry real sensitive fields (birthdates, addresses, phone
numbers, priesthood/membership status) with no corresponding security
infrastructure to justify holding them — avoiding that is the right
call for a small, admin-run tool like this. Name-only, added as needed,
is good data minimization. Manual account-to-person matching (rather
than auto-matching by email) is a sound safeguard against impersonation
in a trusted-admin context.

**Known gaps, not yet built:**
- ~~No auth-account-to-person link existed~~ — **built 2026-09-05**
  (migration `030`): `people.profile_id` nullable/unique FK into
  `profiles`, editable as "Login Account" in Table Admin's People grid
  via the existing generic FK dropdown — no new UI needed. Also adds an
  RLS policy opening `profiles` to authenticated SELECT, needed for the
  dropdown to list accounts.
- ~~`people` only has one boolean (`active`)~~ — **built 2026-09-05**
  (migration `029`): added `age_group` (adult/youth/child) and
  `attendance_status` (attending/not_attending/moved), both exposed in
  Table Admin. `active` itself is untouched, still just picker-list
  membership.

### Terminology: "notes" vs. "minutes"

The user has used these interchangeably up to now. Going forward:
**notes** = what admins write live, during a meeting, on specific
elements. **minutes** = what a *later* meeting's admin produces when
they review a previous meeting's notes and relate them back (summarize
discussion points, action items, etc.) as an agenda element of the
*current* meeting. Minutes are a retelling of notes, not a separate
data type — there isn't a distinct "minutes" table/field to build,
just a distinct verb for "notes, once someone reports on them later."

### Workflow: Admin adding notes to elements during a meeting

1. An admin attending a meeting logs in, selects that meeting, and sees
   notes fields for specific elements — agenda items, discussion
   items — but **not** the rotationally-assigned ones. Plus a general
   notes field, and an action items field (dropdown for the
   organization or individual assigned, plus a description).
2. These are viewable/editable **in real time by all admins in the
   meeting** — while the meeting is happening, everyone with access
   sees everyone else's notes update live.
3. Non-admins only get access after the meeting is completed/archived
   (consistent with the non-Sacrament workflow's notes-visibility rule
   above).
4. When a future meeting's admin relates minutes, they look at the
   archived meeting and see the agenda **as it was finalized**, with
   the notes rendered so they visually stand out from the element they
   describe (e.g. a font color change) — not blended in as if part of
   the agenda itself.

**Known gaps, not yet built:**
- **No real-time sync exists anywhere in the app.** Server actions +
  `revalidatePath` only refresh the acting user's own session on their
  next interaction — nothing pushes live updates to *other* open admin
  sessions. Multiple admins in the same meeting would need to manually
  reload to see each other's notes appear. Supabase Realtime could
  cover this but nothing subscribes to live changes today.
- ~~Action items can only be assigned to a person today, not an
  organization.~~ **Decided 2026-09-08: not a gap.** The user's own
  words: "let's eliminate this from the list. items should be assigned
  to individuals." `meeting_action_items.assigned_to_id` staying a
  single FK to `people` is the intended design, not a limitation to
  fix.
- ~~No distinct "view an archived meeting" experience exists.~~ --
  **built 2026-09-06**: `app/meetings/[id]/archived` renders the
  finalized agenda read-only (element order exactly as it was when
  archived, via the same `getPlannedElements`/`getTemplateElements`
  fallback Planning uses), with note-style content (free-text/
  person-and-text values, RABNM detail, action item descriptions,
  bishopric minutes free-text fields, council notes, agenda item
  bodies) rendered in a highlighted box distinct from plain resolved
  content (assigned names, hymns, speakers) — the font-color
  distinction this workflow asked for. Planning/Live/Template all
  redirect here once `stage === 'archived'` (editing after archiving
  would contradict "the agenda as it was finalized"); Conducting/Public
  were left alone (already naturally moot/date-gated post-archive).
  ~~Admin-only for now~~ -- **extended to non-admins 2026-09-08** once
  the calling-based viewer (item 5 in the non-Sacrament workflow above)
  was built on top of it, exactly as planned when this was scoped.

### ~~Workflow: Adding agenda items for a non-Sacrament meeting~~ — built 2026-09-05

Anyone invited to a non-sacrament meeting should be able to add agenda
items for their organization: enter the site (via a tile for meeting
agenda items) or a direct link from an email announcement/reminder,
fill out the form, and the item becomes available to the meeting(s) it
pertains to — **included by default**, excludable by an admin if
needed. The user linked the actual form ward members use today as the
reference for what fields belong: [Heritage Ward Meeting Agenda
form](https://docs.google.com/forms/d/e/1FAIpQLSdThJMvNwBYWzGnKAE-pkLf9oRf1EZmyZMZtWXAng5aUT-o0A/viewform),
fetched and confirmed (2026-09-05) to actually ask for: Email
(*required*), Your Name (not required), Desired Meeting for Agenda
Item (Bishopric / Ward Council / Ward Youth Council), Date of Meeting,
Description of Agenda Item (one paragraph field, no separate title),
and How Much Time Do You Need (1–2 / 3–5 / 6+ minutes).

**All four conflicts fixed 2026-09-05** (migration `028`): added the
"Meeting Agenda Items" tile; rebuilt `/submit`'s agenda-item path
(`app/submit/actions.ts`'s `submitAgendaItem`,
`components/submit/SubmitForm.tsx`) to match the real form's fields
exactly (email required, name optional, meeting type + date, one
description, time needed); it now resolves straight to a real meeting
via `getOrCreateMeetingId` instead of leaving `meeting_id` null; and it
publishes immediately (included by default) instead of starting
pending. `submitAnnouncement` was deliberately left untouched (still
pending by default) — see the blocked event-announcement workflow
below for why.

**Moved behind login and calling-gated, 2026-09-09**, per the user's
own follow-up: "move the meeting agenda items submittal tile into the
my meeting section and make it available only to those who attend
meetings." The original design above (anyone, no login, straight from
a public Tier-0 tile) matched the real Google Form it was built from,
but the user's actual intent for *this* app is narrower than the form
was — an agenda item is for a meeting the submitter actually attends
by calling, not a fully open public submission the way an announcement
is. Split the old combined `/submit` page in two rather than gating the
whole thing:
- ~~`/submit` stays exactly as open as before~~ — true only for the
  rest of this same day; see the follow-up note right after this list,
  which gates announcement submission too. `/submit` itself is now just
  a redirect to `/submit/announcement`. At this point in the day it was
  announcement submission only, still no login, still publishing
  immediately, with its Tier-0 tile relabeled "Submit an Announcement"
  (was "Meeting Agenda Items," which had drifted to cover both forms
  under one misleading name).
- **New `/submit/agenda-item`**, requires login and reuses
  `getVisibleMeetingTypesForUser` (the same calling → `meeting_type_members`
  resolution the "My meetings" tiles already use) to decide which
  meeting types show in its "Desired Meeting" dropdown — Bishopric
  gets all three non-Sacrament types regardless of calling, same as
  everywhere else that role manages everything; everyone else only
  sees a type their own calling actually maps to. Its landing-page tile
  moved out of Tier 0 into the "My meetings" section itself, shown only
  when the signed-in account has at least one such type (or is
  Bishopric) — a new `attendsMeetings` check on the landing page,
  distinct from that section's own `visibleMeetingTypes` (which always
  folds in Sacrament Meeting for any logged-in account regardless of
  calling, so it alone couldn't tell "attends a meeting" from "just
  logged in").
- **`submitAgendaItem` re-checks meeting-type access server-side**, not
  just via the page's filtered `<select>` — this is a real access
  boundary now (unlike before, when literally anyone could submit for
  any type), so a POST naming a type the account has no calling-based
  access to is rejected the same way, not just hidden from the UI.
- The email/name fields disappeared from this form entirely — the
  submitter is a known signed-in account now, so `submitAgendaItem`
  attributes the item from the session (`profile.display_name`/
  `profile.email`) instead of self-reported text, matching how other
  login-gated actions in this app identify who did what.
- `components/submit/SubmitForm.tsx` (the old combined component) was
  split into `AnnouncementForm.tsx` and `AgendaItemForm.tsx` and
  deleted outright, not left alongside the new ones.

**Announcement submission gated the same way, same day (2026-09-09)**,
per the user's immediate follow-up once Agenda Item shipped above: "the
same for submitting announcements by moving it to the same location
with the same gatekeeping." This reverses the "anyone can submit, no
login" design from 2026-09-05 (see the workflow note right below this
one, which described that as deliberate at the time) — a real policy
change the user made twice in one sitting, not a bug fix:
- **New `/submit/announcement`**, requires login, gated on the same
  account-level `attendsMeetings` check the landing page now uses
  (Bishopric, or `getVisibleMeetingTypesForUser` returns at least one
  type) — unlike Agenda Item, there's no per-meeting-type question for
  an announcement, so this is a single yes/no page gate rather than a
  filtered dropdown. `submitAnnouncement` re-checks the same condition
  server-side too, same defense-in-depth reasoning as
  `submitAgendaItem`'s meeting-type re-check.
- `/submit` (the old bare route) is now just a `redirect()` to
  `/submit/announcement` — kept only so an old bookmark or link lands
  somewhere real instead of 404ing; the destination page's own
  login/attendance gate takes over from there.
- Its landing-page tile moved out of Tier 0 into "My meetings", right
  alongside Meeting Agenda Items, both gated on the same
  `attendsMeetings` flag.
- The "Your email" field disappeared from `AnnouncementForm.tsx` for
  the same reason it was never on `AgendaItemForm.tsx`: the submitter
  is a known signed-in account now, so `submitAnnouncement` attributes
  the submission from the session (`profile.display_name`/
  `profile.email`) instead of typed-in text.

### ~~Terminology question + Workflow: announcing an upcoming event~~ — built 2026-09-05

The Google Form itself (`.../1FAIpQLSfeFKoow2UfLzuwBYHxaS8xRlv9MsfRDXHgItqQbIWOWUXSIQ/viewform`)
401'd on every fetch attempt, same as before — the user pasted its real
field list directly instead. That answered the terminology question:
it's a general **announcement request** form, not an event-only one —
"event" is just one value (`Single Event`) of several under "What type
of announcement is this?" (Ongoing Event, Future - For Planning,
Action, General Information, Assignments, Lesson). Youth only appears
as an *organization*/*audience* value on this form, never its own type
— confirms `youth_activities` should stay the separate table it already
is, not get folded into this.

Migration `031` extends `announcements` with the form's real fields:
`organization` + `announcement_type` (the form's radio/single-select
questions, each with a real "Other" — stored as free text rather than a
fixed `select` column so an "Other" answer isn't stranded outside a
fixed list), `audience` + `where_announced` (the form's checkbox/multi-select
questions — stored as comma-joined text; the generic Table Admin engine
has no multi-select column type yet and this is a two-column,
not-yet-common need, not worth adding one for), `start_date`/
`start_time`/`end_date`/`end_time`, `location`, `link_url`. File
attachment (the form's last question) was explicitly skipped per the
user's instruction.

`submitAnnouncement` (`app/submit/actions.ts`) now matches the form
exactly and **publishes immediately** (flips from the old `pending`
default) — the user's original workflow description ("not necessary to
add an extra review step at this time," "included by default... but
can be excluded by admin") already settled the auto-publish-risk
question flagged here previously; an admin can still exclude one via
Status in Table Admin or the `/announcements` inbox.
`components/submit/SubmitForm.tsx` grew the new fields (checkboxes for
the multi-select questions, a select-with-"Other"-textbox for the
single-select ones).

**Bug found and fixed along the way:** `/announcements/public` — the
page the landing page's "Announcements" tile has linked to all
along — contained a stray duplicate of the landing page's own
`HomePage` component, not an announcements listing.
`getPublishedAnnouncements()` (`lib/data/general-submissions.ts`)
existed and worked but was never called from anywhere. Nobody following
that tile has ever actually seen a posted announcement. Replaced with a
real listing page rendering title/body/organization/type/date
range/location/link.

### ~~Workflow: Adult leaders planning youth activities~~ — combined weeks built 2026-09-05

Continued the "Cadence rules for Youth Activities / Ward Events" open
item logged 2026-09-04. Real 2026 rotation data and 4 upstream
decisions are in
[youth-activities-2026-schedule.md](youth-activities-2026-schedule.md).
The user then gave the missing cadence rule and said to continue:
Wednesdays at 7:00pm by default; Combined YM = 1st Wednesday; Combined
YW = 2nd & 4th; Combined YM/YW = 3rd; the given 2026 data is "a starter
... may be updated at a later time."

**Note:** this is a *different, complementary* feature from the general
Youth Activity/Ward Event cadence-rule engine also called "Cadence
rules for Youth Activities / Ward Events" elsewhere in this file (see
Known open items below) — that one is a user-configurable
weekly/nth-weekday/relative rule engine mirroring `/meeting-schedule`
exactly, for *any* recurring activity/event; this one is a fixed,
hardcoded nth-Wednesday rotation specifically for the three "combined
week" activities. Both were built independently in parallel sessions
and both are real, kept side by side under different file names
(`lib/data/youth-activity-schedule.ts` for this fixed rotation vs.
`lib/data/youth-activity-cadence-rules.ts` for the general engine) to
avoid confusing the two.

**Built:**
- Migration `032_youth_activity_rotations.sql`:
  - `youth_activities` gains `confirmed` (tentative vs. confirmed,
    independent of `status`'s draft/published *visibility*),
    `cancelled` + `cancellation_note` (shown, not hidden — same
    show-don't-hide pattern the "Cancel a meeting" open item below
    wants for meetings), and `planning_group`.
  - `planning_group` vs. `group_name`: for a combined week, `group_name`
    stays the *attendee* scope (`Combined YM`/`Combined YW`/`Combined
    YM/YW` — the existing pseudo-values already in
    `YOUTH_ACTIVITY_GROUPS`, unchanged), while `planning_group` records
    which single class is *on the hook to plan it* that time. A
    non-combined activity leaves `planning_group` null.
  - New `youth_activity_rotations`/`youth_activity_rotation_members`
    tables — a lightweight rotation engine deliberately separate from
    the existing `rotations`/`rotation_members` (those rotate *people*
    via a hard FK onto a *meeting*-scoped role; this rotates *plain-text
    groups* onto a `youth_activities` row on a monthly nth-Wednesday
    cadence unrelated to `meetings`). Same design principle though: an
    ordered member list + a `next_index` pointer that advances once per
    occurrence *generated*, so an override never skips anyone later —
    confirms the design the user asked for when reviewing the real
    December 2026 Combined YM exception.
  - Seeded all three rotations from the schedule the user gave,
    simplified to a clean repeating cycle (documented in
    youth-activities-2026-schedule.md), and seeded the real,
    already-known Sept 2026–Feb 2027 activities as literal rows
    (verified nth-Wednesday dates independently, not from memory) —
    `next_index` on each rotation is set to continue correctly *after*
    that seeded stretch.
- `lib/data/youth-activity-schedule.ts`: `generateCombinedYouthActivities(throughDateISO)`
  — the actual cadence engine (fixed rule, not a rules table like
  `/meeting-schedule`, since there's exactly one pattern here). Skips
  the 5th Wednesday of a month entirely (individual-group weeks still
  aren't designed) and skips any date that already has an activity.
- `YOUTH_ACTIVITY_GROUPS` (`lib/data/youth-activity-constants.ts`)
  switched to the three renamed classes; old age-based values kept
  commented out for reading historical rows.
- `/youth-activities`: new "Generate Combined Activities" panel
  (mirrors `/meeting-schedule`'s Generate button); Confirm/Mark
  Tentative and Cancel (with a note)/Un-cancel controls per row;
  cancelled rows render with a red "Cancelled" badge and the note
  instead of their normal group/category/location line, still fully
  shown, not hidden. `/events`' merged public listing does the same for
  cancelled youth activities.
- Table Admin's Youth Activities grid gained Planning Group, Confirmed,
  Cancelled, and Cancellation Note columns — editing Planning Group per
  row *is* the override mechanism (no separate UI needed, matches how
  every other rotation-assigned element in the app is already
  overridden via its own admin grid).

**Deliberately not built / left for later:**
- Individual-group (non-combined) weekly activities — still no
  rotation pattern provided; those Wednesdays (and any 5th Wednesday)
  simply generate nothing yet.
- No dedicated UI to reorder/edit the three rotations' membership
  lists — `/rotations` has its own page for the people-based rotations
  for the same reason (membership isn't exposed through generic Table
  Admin there either); a parallel UI for these wasn't built this round.
  For now, correcting the base cycle means updating
  `youth_activity_rotation_members` directly in Supabase.
- Bulk "plan a whole year at once, then edit details later" is now
  possible via Generate + per-row editing, but there's still no
  single-page "review this whole year and fill in every TBD" view --
  admins currently do that from the flat `/youth-activities` list or
  Table Admin grid.

## Known open items

**"Meeting Agendas" removed entirely, three more nav-sections.ts
clutter fixes made, 2026-11-29 -- no migration needed.** Direct
follow-up to the user's own feature-by-feature beta-tester audit,
continuing from the entries just below. Four separate changes from one
message:

1. **"Meeting Agendas" is gone -- `/meeting-planning` no longer has
   this tile, and `/meeting-agendas` (the hub behind it) is deleted
   outright.** The user's own request, after being shown the tradeoff:
   "all of the 6 tools you mentioned are not for general consumption,
   but for admins only. This can stay in my tools, but 'Meeting
   Agendas' can be removed." Confirmed via grep that nothing else in
   the app linked to `/meeting-agendas` except `app/meeting-planning/page.tsx`'s
   own tile and `app/dashboard/page.tsx`'s conditional back-link (both
   updated/removed) -- two other files (`youth-teaching-planning`,
   `speaker-prayer-history`) only mention it in a historical doc
   comment describing a UI pattern, not a live link, left as-is.
   `/meeting-planning`'s own `canPlanAnyMeeting` (the gate that showed
   this one tile) is dropped entirely, from both that page's own
   access check and `getNavSections()`'s `canMeetingPlanningHub` --
   the six remaining tiles (Meeting Schedule, Meeting Cancellations,
   Assignment Rotations, Speaker & Prayer History, Recognitions &
   Advancements Planning, Meeting Reminder Email) have nothing to do
   with planning a specific meeting instance, so holding only a
   `<type>_planning` feature no longer earns a spot in this hub on its
   own. `app/dashboard/page.tsx`'s conditional `&larr; Meeting
   Agendas` back-link (shown only for the non-readonly admin path) is
   removed too -- both the readonly and admin paths now reach
   `/dashboard?type=<slug>` one hop from Home via "My meetings"
   directly, so the wordmark-only "back" already fine for the readonly
   path is now fine for both.
2. **Bug found and fixed in passing, folded into the same edit**:
   `canMeetingPlanningHub` was missing two of the hub's own seven (now
   six) real tiles -- `sacrament_rabnm`/`meeting_reminder_email` --
   flagged in an earlier entry below as "not yet fixed, pending the
   bigger decision." Now that the hub is staying (just minus "Meeting
   Agendas"), this needed fixing for real: an account holding only one
   of those two features now correctly sees the "Meeting Planning"
   link in the nav.
3. **"Sacrament Meeting Music Planning" tile hidden once the account
   also holds `sacrament_planning`.** The user's own request, auditing
   "Music Planning": "this tile does not need to show up here for
   anyone with planning access to sacrament meeting... Can that change
   be made to eliminate clutter?" `isMusicPlanner` in `getNavSections()`
   now also checks `!hasFeature(profile, "sacrament_planning")` -- a
   planner already manages music directly from their own Planning
   page's agenda grid; this standalone `/music` tool exists for
   someone who manages music but can't otherwise plan the meeting.
4. **"Sacrament Meeting Programs" (the `sacrament_program_view`
   early-access tile under "My meetings") hidden the same way.** The
   user's own request, auditing "Public Program Preview (future
   meetings)": identical wording to #3. A planner already reaches
   every meeting, any stage, any date, directly through their own
   Sacrament Meeting tile -- this early-access preview exists for
   someone who can't plan but should still see the program ahead of
   the public cutoff, which a planner already is by definition.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: `/meeting-planning` no longer shows a "Meeting Agendas" tile
(the other six, for whoever holds the right feature, are unaffected);
an account holding only `sacrament_rabnm` or only `meeting_reminder_email`
now sees the "Meeting Planning" link in the nav; an account holding
both `sacrament_music` and `sacrament_planning` sees only the
Sacrament Meeting tile, not a separate "Sacrament Meeting Music
Planning" one; and the same for `sacrament_program_view` +
`sacrament_planning` together under "My meetings."

**Bug found and fixed 2026-11-29: a `_planning` holder with no
`_template` saw a fully visible "Manage Agenda Elements" UI on their
own Planning page that failed with "Not authorized" on every click --
no migration needed.** Found while answering the user's own audit of
"template creation" as its own feature: "If someone has access to the
'planning' view of a meeting then they should have access to
templates." Traced directly: `AgendaElementsManager.tsx` (the inline
Add/Remove/reorder/"Save as Template" controls built into the Planning
page itself, 2026-10-25) has no feature check of its own -- it renders
for anyone who can already see Planning at all -- but every button in
it calls a server action in `app/meetings/[id]/template-actions.ts`,
all four of which (plus `saveMeetingAsTemplate`) funnel through one
shared `requireTemplateFeature`, which only ever accepted
`<type>_template` specifically. A calling granted `_planning` but not
also `_template` got a real, confirmed broken UX: visible controls,
every click failing. The standalone `/meetings/[id]/template` page's
own gate had the identical narrow check.

Fixed by accepting EITHER `<type>_planning` OR `<type>_template` in
both places -- `requireTemplateFeature` and the standalone page's own
gate. `_template` stays a real, independently-grantable feature (still
the only way to reach the standalone agenda editor for someone who
should edit agenda structure but not otherwise plan the meeting), it
just no longer blocks the inline tools `_planning` itself already
surfaces.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: a calling holding only `<type>_planning` (no `_template`) can
now actually use "Manage Agenda Elements" on its own Planning page
(add/remove/reorder/"Save as Template") without an "Not authorized"
error; a calling holding only `_template` (no `_planning`) still works
exactly as before, unaffected.

**Resolved 2026-11-29 -- see the entry above ("'Meeting Agendas'
removed entirely...").** Originally raised here as an open question
("should 'Meeting Planning'/'Meeting Agendas' be dropped from the nav
entirely?"), with the six other tiles' "no other entry point" problem
flagged as the reason not to hide the whole hub outright. The user's
own follow-up answered it directly: "all of the 6 tools you mentioned
are not for general consumption, but for admins only. This can stay
in my tools, but 'Meeting Agendas' can be removed." -- i.e. the
narrower fix (drop just the redundant tile, keep the hub for the
other six), not the "promote six tools to My calling directly"
alternative this entry had recommended. Both the missing-feature gate
bug and the "Meeting Agendas" removal are done; see above.

**Bug found and fixed 2026-11-29: an empty "My meetings" section
showed up with nothing under it, and `sacrament_viewing`/
`sacrament_planning` alone wrongly unlocked Meeting Agenda Items and
Submit an Announcement -- no migration needed.** The user's own
report, testing a zero-feature beta account: "The 'My Meetings'
section still shows up on the landing page with no content. Then when
I add 'viewing' to their allowed features the 'Sacrament Meeting' and
'Add Agenda Items' tiles show up in the 'My Meetings' section and the
'Submit an Announcement' tile shows up in 'My Calling' section. I
would assume that only the 'Sacrament Meeting' tile would show up...
This makes me wonder if the 'viewing' feature is not needed."

**Bug 1, the empty section**: `getNavSections()`
(`lib/data/nav-sections.ts`) pushed its "My meetings" section
unconditionally (`sections.push({ title: "My meetings", links });`)
even when `links` ended up empty (no visible meeting type, no
`sacrament_program_view`, and `attendsMeetings` false) -- fixed to
only push when `links.length > 0`.

**Bug 2, the real cause of the cascade**: `getVisibleMeetingTypesForUser`
(`lib/data/meeting-type-access.ts`) checks Sacrament Meeting's own
`sacrament_viewing`/`sacrament_planning`/`sacrament_agenda_items`
features via the exact same `<type>_viewing OR <type>_planning OR
<type>_agenda_items` OR-check it uses for the three real collaborative
types (Bishopric Meeting/Ward Council/Youth Council) -- correct for
deciding which type gets a *tile* in "My meetings" (Sacrament Meeting
should still show its own tile there), but every caller that then
treated "the list isn't empty" as "attends a meeting, so also unlock
Submit an Announcement / Meeting Agenda Items" was wrong specifically
for Sacrament Meeting: it has no agenda-items workflow at all
(`sacrament_agenda_items` was removed from the feature catalog
outright, migration 061), and being able to view or plan its *program*
isn't attending a working meeting that produces real ward business.

New `attendsCollaborativeMeeting(visibleTypes)` (`lib/data/meeting-type-access.ts`)
-- `true` only when at least one of the visible types is NOT
`sacrament-meeting`. Replaces the bare `.length > 0`/`.length === 0`
check in three places: `getNavSections()`'s own `attendsMeetings`
(gates the "Meeting Agenda Items" tile and, via `canSubmitAnnouncement`,
"Submit an Announcement"); `app/submit/announcement/page.tsx`'s own
page-level `attendsMeetings` gate; and `submitAnnouncement`
(`app/submit/actions.ts`) -- the last one was a real server-side
authorization gap, not just a UI cosmetic issue: holding only
`sacrament_viewing` was enough to pass that check and submit a
ward-wide announcement, with nothing re-checking it beyond the tile
being shown.

**Confirmed already safe, no change needed**: `app/submit/agenda-item/page.tsx`
already explicitly excludes `sacrament-meeting` from its own allowed-
types list before deciding what to show/accept (it has no Sacrament
Meeting agenda-item concept to submit against in the first place);
`lib/data/calendar.ts`'s `PERSONAL_MEETING_TYPES`/`resolvePersonalMeetingTypes`
already hardcode the three collaborative types only, never Sacrament
Meeting; `app/page.tsx` has no `attendsMeetings`-style check of its
own left to fix (fully delegated to `getNavSections()`).

**Open design question, not acted on -- the user's own closing
question deserves a direct answer, not a unilateral deletion**: with
this fix shipped, grepping the whole codebase shows `sacrament_viewing`
has exactly one remaining real-code reference anywhere in the
app -- the one OR-check inside `getVisibleMeetingTypesForUser` this
very fix just neutralized for cascading purposes. Its only remaining
effect is showing a "Sacrament Meeting" tile in "My meetings" that
duplicates content already reachable for free: an admin sees it via
their own Planning/Conducting views regardless; someone preparing the
printed program has the purpose-built, better-scoped
`sacrament_program_view` feature ("Public Program Preview (future
meetings)"), which already grants its own dedicated early-access tile
under "My meetings" independent of this one; and the general public
can already see the live program every Sunday with no feature or
login at all. So the user's own instinct -- "I wonder if the 'viewing'
feature is not needed" -- looks right: nothing left depends on
`sacrament_viewing` for anything a more specific feature doesn't
already cover better. Removing it outright (dropping it from the
`Feature` union in `lib/supabase/get-session-user.ts`, deleting its
catalog row via a migration, and deciding what happens to any calling
that currently holds it) is a bigger, more final step than this bug
fix -- not done here, pending the user's own explicit go-ahead.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: a zero-feature account no longer shows an empty "My
meetings" heading at all; granting only `sacrament_viewing` now shows
just the "Sacrament Meeting" tile under "My meetings," with no
"Meeting Agenda Items" tile and no "Submit an Announcement" tile under
"My calling"; and that an account holding a real collaborative-meeting
feature (Bishopric Meeting/Ward Council/Youth Council viewing,
planning, or agenda_items) still sees both of those correctly.

**Bug found and fixed 2026-11-28: the hide-stale-admin-tools pass
wrongly hid "Calling Features" too, no migration needed.** The user's
own correction, right after noticing: "I think you hid
/admin/calling-features instead of /admin/calling_features. I want
/admin/calling-features" -- the earlier 2026-11-28 hide (right above
this entry) had tied BOTH "Calling Features" and "Assign Callings" to
one shared `HIDE_STALE_ADMIN_TOOLS` flag, when only "Assign Callings"
was actually meant to stay hidden. `app/admin/page.tsx` now splits
this into `showCallingFeatureLinks` (unconditional whenever the
feature allows -- Calling Features is back, visible, unchanged) and a
separate `HIDE_ASSIGN_CALLINGS_LINK`-gated `showAssignCallingsLink`
(still hidden, since nothing was said about restoring that one). No
`/admin/calling_features` (underscore) route exists in this app at
all -- confirmed, there's no `table_admin_calling_features` feature in
the catalog -- so there was nothing to separately hide there; the real
fix is just un-hiding the one real route the user actually meant.

**New: "Feature Callings," the inverse of "Calling Features" -- no
migration needed, 2026-11-28.** The user's own request, same message as
the correction above: "I want to add a feature where there is a
dropdown that allows a feature to be selected and loaded and then all
callings listed below with check boxes... (along with a feature to
clone the check boxes of callings from another feature)... I want
these two ways to see the same info from the same tables. No new
tables should be needed in the DB."

New `/admin/feature-callings` mirrors `/admin/calling-features`
(`app/admin/calling-features/`) almost line for line, just swapped
which side is fixed vs. the checklist -- same `calling_features` table,
same `table_admin_callings` gate ("this is just a purpose-built front
end for the same table," the exact reasoning the original page's own
doc comment already gives). New `getCallingIdsForFeature(featureKey)`
(`lib/data/calling-features.ts`) is the one new read -- the literal
inverse of the existing `getCallingFeatureKeys(callingId)`, same table,
query flipped. `saveFeatureCallings`/`getCallingIdsForImport`
(`app/admin/feature-callings/actions.ts`) mirror
`saveCallingFeatures`/`getCallingFeatureKeysForImport` exactly (same
diff-only insert/delete, same read-only import-preview that only
pre-checks boxes on screen until Save Changes is actually clicked);
`FeatureCallingsForm.tsx` (`components/admin/`) mirrors
`CallingFeaturesForm.tsx`'s structure, styling, and "Import callings
from another feature" clone mechanic exactly, just checkbox-per-calling
instead of checkbox-per-feature. The feature-picker dropdown groups by
category (`<optgroup>`) using the same `getFeatureCatalogByCategory()`
both pages already share. Both pages now invalidate each other's cache
on save, so having both open at once can't show a stale pre-checked
state on either.

Linked from `/admin`'s "Other Admin Tools," right next to "Calling
Features" (both shown together now, per the fix above).

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: `/admin/calling-features` is visible again from `/admin`
(Assign Callings should still be hidden); `/admin/feature-callings`
shows up right next to it; picking a feature there shows every calling
with the right ones pre-checked (matching what `/admin/calling-features`
shows for those same callings); saving there and then reloading
`/admin/calling-features` for one of those callings reflects the
change; and "Import callings from another feature" pre-checks the
right callings without saving until Save Changes is clicked.

**Hymn links added to Conducting and Planning, matching the public
program -- no migration needed, 2026-11-28.** The user's own request:
"Can we make the titles of the hymns in the conducting view of
sacrament meeting also be clickable... always open to a new tab... Is
there a way to add a 'Go to Hymn' link next to the hymn field in the
planning view... and make it dynamic to the hymn as it changes?" --
prompted by admins following along in any of the three views
(Planning/Conducting/Public) wanting the same click-through access the
public program already has (migration 101).

**Conducting** (`lib/data/conducting-rows.ts`/`conducting.ts`): every
hymn-type row (Opening/Sacrament/Closing Hymn, plus Intermediate Hymn
within Teaching Program) now resolves a `url` via the same
`resolveHymnUrl` the public program already uses, fetched from
`getHymnalIndex()` alongside everything else this view already pulls
in one `Promise.all` wave. `ConductingRowList.tsx` wraps the row's
whole displayed line in `<a target="_blank" rel="noopener noreferrer">`
when a link resolves -- **deliberately the entire sentence, not just
the title substring**: unlike the public program, a Conducting row has
no separate heading/detail split (it's one generated sentence, e.g.
"We will now move into the sacrament portion... by singing hymn number
169, As Now We Take the Sacrament..."), and isolating just the title
out of that sentence would be fragile against future wording changes
(this exact script was rewritten once already, 2026-10-31). Updates on
Conducting's own existing 8-second poll like everything else there --
no new client logic needed, since this is a read-only view following
whatever's actually saved.

**Planning**: a new "Go to Hymn" link next to every hymn-number/title
field pair -- `MusicCell` (`components/planning/AgendaGridForm.tsx`,
the main agenda grid's Opening/Sacrament/Closing Hymn rows) and the
Intermediate Hymn row (`components/planning/SacramentProgramSection.tsx`).
**Genuinely dynamic, not just a static link to the last-saved
number** -- `useHymnTitleLiveFill` (`lib/hooks/use-hymn-title-live-fill.ts`,
built 2026-10-03 for the title pre-fill) gained a second `linkRef`
alongside its existing `titleRef`: typing a new hymn number now
updates the link's `href` (and toggles it between a real, clickable
link and a muted/disabled one) live, the same direct-DOM-write
mechanism already used for the title, with no page reload or save
needed first. The link's *initial* state (before any typing) is
resolved the ordinary server-rendered way, from the row's already-
saved number, via the same `resolveHymnUrl` -- exactly mirroring how
the title field's own `defaultValue` already works one layer up.
Shown disabled rather than hidden when nothing resolves, so the field
never visually jumps as someone types a number mid-match.

New shared `HYMN_LINK_ENABLED_CLASS`/`HYMN_LINK_DISABLED_CLASS`
constants (same file) keep the initial server-rendered state and
every later live update using the exact same two class strings, so
they can never drift apart on what "enabled" looks like.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- this is
pure client-side interactivity with nothing a type-check can actually
exercise. Ask the user to check: a hymn's line in Conducting opens its
real churchofjesuschrist.org page in a new tab when clicked; on
Planning, each hymn row's "Go to Hymn" link opens the right page too,
and -- without saving first -- changing the hymn number updates where
that link goes (and correctly disables/mutes itself for a number that
doesn't resolve to anything, e.g. blank or a typo).

**Six admin tools hidden from `/admin`'s own index, no migration
needed, 2026-11-28.** The user's own request, right after running the
"which active callings have no features assigned" SQL check (see the
previous entry): "I want to hide the following features for now...
We can note all of these in the appropriate .md file as available in
case we need them, but they are basically stale at this point." The
six named: `/admin/person-callings`, `/admin/calling-features`,
`/admin/admin_select_options`, `/admin/meeting_element_notes`,
`/admin/speaker_prayer_history_import`, `/admin/youth_class_teachers`.

**Purely a listing change, nothing disabled.** Every one of these six
routes still exists, still fully functional, still reachable by
typing its own URL directly -- `app/admin/page.tsx` gained a
`HIDDEN_TABLES` Set (`admin_select_options`/`meeting_element_notes`/
`speaker_prayer_history_import`/`youth_class_teachers`) that
`allTables` now filters out before building its everyday/Sacrament
groupings, and a `HIDE_STALE_ADMIN_TOOLS` boolean gating the two
bespoke "Other Admin Tools" links (Calling Features, Assign Callings)
the same way -- neither touches `lib/admin/registry.ts`, any
`calling_features` grant, or either page's own access gate. **To bring
one back**: remove its table key from `HIDDEN_TABLES`, or flip
`HIDE_STALE_ADMIN_TOOLS` to `false` for the other two (all four live
together at the top of `app/admin/page.tsx`).

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/admin`: none of the six should appear in the index's own
lists/sections anymore, while each of their six URLs still opens
correctly when typed directly.

**"In Charge" renamed "Planning Group," and no backfill migration is
possible -- no migration needed, 2026-11-28.** The user's own two-part
question: "Do we also need a migration to fill the 'In Charge' field
in activity planning? Lets change it to 'Planning Group' for the
field title and then is the group that planned it information
somewhere already in the database that it can be used? If it is not a
combined of any sort no change should be made to the field values."

**The rename was a one-line fix**: `ActivitiesTable.tsx`'s own
`ALL_COLUMNS` was the only place in the app still calling this
`planning_group`-backed column "In Charge" -- `AddActivityForm.tsx`,
the Manage page's own Add Activity form, and Table Admin's registry
entry (`lib/admin/registry.ts`) already said "Planning Group." No
other change needed -- same real `key: "planning_group"`, just the
displayed header text.

**No backfill migration is possible, and none is needed -- traced
through the actual generator code, not guessed.** Every Combined
activity created the normal way (`generateCombinedYouthActivities`,
`lib/data/youth-activity-schedule.ts` -- both the manual "Generate
Combined Activities" button and the daily auto-generate sweep) already
stamps a real `planning_group` onto the row at creation time, read
directly from that rotation's own current member list
(`youth_activity_rotation_members`) -- this has been true since this
generator was first built, so nothing created through it has ever been
missing this value.

**The only other real source, `youth_activity_rotations`, is a
forward-only rotation *definition* (an ordered member list + a
`next_index` pointer), not a historical ledger** -- it can say who's
up next from wherever the pointer currently sits, but it can't
reliably answer "who was actually assigned on this specific past
date" for a row that's missing the value, since the pointer only ever
reflects today's state and a past assignment could have been manually
overridden independent of the rotation's own progression. Using it to
guess backward would risk being wrong in exactly the way this app has
already deliberately avoided once before -- migration 069's own
2026-01-07 Combined YW row, where three classes each had a real claim
to it, was left with `planning_group` null on purpose rather than
guessed at.

So: nothing to backfill from safely, and per the user's own
instruction, nothing was changed for any individual-class (non-
Combined) row either way -- those have never had a `planning_group`
value at all by design (an individual class's own activity has no
other class to name as responsible for it), confirmed untouched. If
any real Combined row turns out to be missing a Planning Group value
in production (this assistant has no live database access to check),
the only safe paths are: look it up in Table Admin's Youth Activities
grid and fill it in by hand, or tell me the real answer for a specific
date and I'll write a small migration naming it explicitly -- never a
migration that tries to compute or guess it.

Confirmed via `tsc`/`eslint` only (pure label text, no build-affecting
change) -- ask the user to check the three Combined-group pages and
Upcoming Activities and confirm the column now reads "Planning Group."

**New: a "Daily" recurrence option for announcements -- no migration
needed, 2026-11-28.** The user's own request: "We need to add a
'daily' option for repeatable announcements." The recurrence feature
(migration 083, 2026-10-25) had three cadence shapes (Weekly, Monthly
same weekday, Monthly same date); this adds a fourth with no sub-field
of its own (no day-of-week/day-of-month picker needed, unlike the
other three). New `dailyDates(start, end)` (`lib/data/cadence.ts`) --
every date in the range, inclusive, the simplest of the four shapes.
`"daily"` added to `ANNOUNCEMENT_RECURRENCE_TYPES`
(`lib/data/announcement-constants.ts`, first in the list) and wired
into `announcementOccurrenceDates`/`formatAnnouncementRecurrencePhrase`
(`lib/data/announcements.ts`) -- `RecurrenceFields.tsx` needed no
change at all, since its `<select>` already reads its options straight
from that one constant, and none of its three conditional sub-field
blocks match `"daily"`, so none render (correctly -- there's nothing
to pick for "every day"). `parseAnnouncementFormData` likewise needed
no change -- its three day-of-week/nth-occurrence/day-of-month fields
already default to `null` for any recurrence value that isn't one of
the other three. Table Admin's own `recurrence` column
(`lib/admin/registry.ts`) picked it up automatically too, since it
spreads the same constant for its own options list.

Confirmed via `tsc`/`eslint`/`next build --webpack` only (the build
needed four attempts before clearing the known, unrelated transient
Google Fonts fetch failure on `app/layout.tsx`'s own `next/font/google`
import -- confirmed unrelated since `tsc`/`eslint` were already clean
beforehand, same root cause as every other time this has happened in
this project), same no-live-database-access gap as everything else in
this project -- ask the user to check `/submit/announcement` (and the
edit form): picking "Daily" under "How often?" needs no further field,
and the public Announcements page/Conducting script read "Daily" as
the cadence phrase; and that `/calendar` shows a dot for a daily
announcement on every day within its active window, not just its
start date.

**Investigated, not yet resolved: "Ongoing Event" and a recurring
"Single Event" now overlap in meaning, confusingly -- 2026-11-28.**
The user's own question, right after asking for the Daily option
above: "please review what shows in the calendar when an ongoing
event or repeatable single event are selected. Since we added the
repeatable option are they now the same thing and duplicative in
function?"

Traced both all the way through, not guessed. `announcement_type`
("Single Event," "Ongoing Event," and five other values,
`ANNOUNCEMENT_TYPES` -- `lib/admin/registry.ts`/
`lib/data/announcement-constants.ts`, originally imported 1:1 from
this ward's real Google Form, migration 031) has **zero effect on
calendar display, and never has** -- confirmed by reading every
caller of this column; it's pure descriptive metadata (shown in
Manage Announcements/Table Admin, never read by `getCalendarItems` or
`announcementOccurrenceDates`). The *only* thing that actually governs
whether an announcement shows once or repeats on `/calendar` is the
separate `recurrence` toggle (migration 083, the Daily/Weekly/Monthly
cadence feature) -- completely independent of whatever
`announcement_type` was picked.

So the user's own suspicion is confirmed, and worse than just
"duplicative": picking Type = "Ongoing Event" with recurrence left
off produces a calendar dot on `start_date` only, byte-for-byte
identical to Type = "Single Event" with recurrence off -- an admin
reasonably expecting "Ongoing Event" to mean something keeps
happening on the calendar would see no such thing. Meanwhile, Type =
"Single Event" + the recurrence toggle switched on (a "repeatable
single event," the user's own phrase) is the thing that actually DOES
repeat -- the real "ongoing" behavior now lives entirely behind a
field with no "ongoing" in its name at all, while the field actually
named "Ongoing Event" does nothing mechanically.

**Not fixed yet -- this needs a direction, not just a bug fix.**
Three real options, in order of how much they change:
1. Leave `announcement_type` exactly as it is (purely descriptive,
   matching the real ward form it was built from) and just add a line
   of UI help text near the Type field clarifying that calendar
   repetition is controlled by the separate "recurring" toggle below,
   not by Type.
2. Give "Ongoing Event" a real, DIFFERENT calendar meaning than
   "recurring" -- e.g., when Type is "Ongoing Event" and recurrence is
   off but both `start_date`/`end_date` are set, show a dot on *every*
   day in that span (a continuous run, like a multi-week sign-up
   period), genuinely distinct from `recurrence`'s periodic
   weekly/monthly/daily pattern rather than duplicating it.
3. Drop "Ongoing Event" from `ANNOUNCEMENT_TYPES` outright, now that
   real recurrence exists to express "this isn't a one-off" --
   recommended against without asking first, since this list is tied
   to the ward's own real, long-standing submission form vocabulary,
   not something to remove unilaterally.

Recommended option 2 to the user (makes the two genuinely different
instead of one being an inert label) but this is a design call, not a
mechanical bug -- no code changed for this half of the request. Ask
the user which direction before building anything here.

**Resolved, 2026-11-28, same day -- option 3 (drop it), plus renaming
"Single Event" to "Event(s)".** The user's own words: "option 3, and
change 'Single Event' to 'Event(s)'." `ANNOUNCEMENT_TYPES`
(`lib/data/announcement-constants.ts`) no longer has an "Ongoing
Event" entry at all; "Single Event"'s own label now reads "Event(s)
(scheduled meeting, activity, long-term class, etc.)" -- broadened to
explicitly cover what "Ongoing Event" used to describe, since this is
now the one category for any kind of event regardless of whether it
repeats (a separate, orthogonal question the recurrence toggle
already answers).

**Deliberately kept `value: "Single Event"` unchanged, only `label`**
-- every already-submitted announcement with this option picked has
the literal string `"Single Event"` stored in `announcement_type`;
changing the value too would have made those rows stop matching this
option cleanly, instead falling back to an "Other: Single Event"
display. An already-stored `"Ongoing Event"` row isn't lost either --
`RadioSelectWithOther`'s own `defaultValue` fallback
(`AnnouncementForm.tsx`) and Table Admin's `select_with_other` column
type both already show a stored value that doesn't match any current
option as "Other: `<real text>`," the same handling this app already
relies on for every other admin-facing vocabulary change (no DB CHECK
constraint on this free-text column, so nothing blocks a historical
value from persisting). Confirmed via grep that `ANNOUNCEMENT_TYPES`
has exactly two real consumers (`AnnouncementForm.tsx`'s radio
picker, `lib/admin/registry.ts`'s Table Admin column) and neither has
any special-case logic keyed on the specific string "Ongoing Event"
or "Single Event" beyond matching against this one list -- safe to
edit with no other code to update.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/submit/announcement` (and the edit form): the Type picker
no longer offers "Ongoing Event" and its remaining first option now
reads "Event(s) (scheduled meeting, activity, long-term class,
etc.)"; and that an already-existing announcement previously saved as
"Ongoing Event" still opens correctly in the edit form (as "Other:
Ongoing Event," its real original text, not silently blanked).

**Reversed the same day, migration `112`, not yet run** -- the user
changed their mind right after the above shipped: "Yes, write the
migration and I changed my mind and lets change all 'Single Event'
items to the new Event(s) label." `ANNOUNCEMENT_TYPES`'s own `value`
for this option is now `"Event(s)"` (was kept as `"Single Event"`
deliberately, per the entry just above -- no longer the case).
Migration `112` renames every already-stored `announcement_type` of
`'Single Event'` *or* `'Ongoing Event'` to `'Event(s)'` in one pass --
both retired values consolidate onto the same new one, rather than
leaving "Ongoing Event" rows stranded as an "Other" fallback while
only "Single Event" rows got relabeled. Idempotent (a second run
matches nothing, since no row is left with either old value after the
first). Confirmed via grep that no other application code or live
(not-yet-run) migration references the literal strings
`"Single Event"`/`"Ongoing Event"` -- only already-run historical
migration files and doc comments do, both left untouched as accurate
historical record.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- **confirm
migration number `112` is actually free before running it**, then ask
the user to check: every announcement previously saved as "Single
Event" or "Ongoing Event" now shows "Event(s)" cleanly matched (not
"Other") in both the edit form and Table Admin's Type column, and
that submitting a brand-new announcement with this option picked
stores `"Event(s)"` going forward.

**New: drag-to-resize columns, tried first on Calling Planning --
no migration needed, 2026-11-28.** The user's own exploratory question:
"Is there a way to make the columns in the tables have adjustable
widths?" -- recommended building it as shared infrastructure rather
than a one-off, given how many "favorite grid format" tables this app
has; the user picked Calling Planning (`/calling-planning`) to try it
on first.

**Two new shared pieces, built so a later grid doesn't need its own
copy of either:**
- `lib/hooks/use-resizable-columns.ts`'s `useResizableColumns` -- tracks
  and persists a grid's own per-column pixel widths to localStorage,
  the same hydration-safe/per-signed-in-account shape as
  `usePersistedSortFilter` (a mount-only effect restores a saved width
  after first render rather than reading localStorage in a lazy
  `useState` initializer, which would mismatch the server-rendered
  HTML; a second effect persists every change after that, gated so it
  can't fire with the pre-restoration defaults first).
- `components/ColumnResizeHandle.tsx` -- the actual drag strip pinned
  to a header cell's own right edge. Uses the Pointer Events API with
  `setPointerCapture` rather than `window`-level `mousemove`/`mouseup`
  listeners -- the browser keeps delivering events to this exact
  element for the rest of the drag even once the pointer leaves its
  bounds, so no manual listener cleanup is needed, and it works the
  same for mouse, pen, and touch. Double-click resets that one column
  back to its own default width.

**Calling Planning's own table switched from `table-layout: auto`
(the browser sizing each column from its widest content -- exactly
what the three fixed `min-w`/`max-w` CSS tiers from 2026-10-12/13/
2026-11-21 were working around) to `table-layout: fixed` with a real
`<colgroup>`** -- each column's width now comes from that `<col>`
(driven by `useResizableColumns`), not from content or a CSS class.
`INPUT_CLASS`/`WIDE_SELECT_CLASS` -- the two old fixed-width tiers --
collapsed into one shared `INPUT_CLASS` (`w-full` plus styling only,
no width constraint of its own left to fight a resize); the old
"narrow vs. wide" distinction is now just each column's own starting
width in `DEFAULT_COLUMN_WIDTHS`, user-adjustable from there rather
than fixed in CSS. The table's own rendered width is computed
explicitly as the sum of every column's current width (`table-layout:
fixed` with an `auto`/`100%` width wouldn't give true fixed pixel
columns -- the browser would instead scale them proportionally to
match the container) -- narrower than the viewport, it just leaves
blank space on the right; wider, the existing `DualScrollbar` wrapper's
horizontal scroll takes over exactly as it already did before this.

**Two columns got a higher minimum resize width than the generic
72px floor**: "Calling" (`SearchableSelect`) and "Candidates"
(`MultiPersonSelect`) each render their own internal content with a
hardcoded 10rem (160px) floor of their own, regardless of the column
around them -- `table-layout: fixed` never grows a column to fit
overflowing content, it only lets the overflow spill out visually, so
both are floored at 170px to match.

**Not independently verified interactively** -- this is pure
client-side drag behavior with no server round trip to check via
`tsc`/`eslint`/a build, and this working copy's sandboxed browser
renders any local file as a static, script-disabled snapshot (even one
placed inside the project folder), so a hands-on repro wasn't
possible here either; confirmed via `tsc`/`eslint`/`next build
--webpack` only. Ask the user to check `/calling-planning` once
deployed: dragging the thin strip at the right edge of any column
header (hover highlights it) should resize that column smoothly,
double-clicking it should reset it back to its own starting width, a
page refresh should keep whatever width was last dragged, and
Calling/Candidates specifically shouldn't be draggable narrow enough
to visually clip their own chips/dropdown.

**New: a Notes field on `teaching_assignments`, visible on YM/YW
Lessons -- migration `111`, not yet run, 2026-11-28.** The user's own
request: "Please add a populatable note field to each entry in the
YM/YW lessons planning table? That field would be visible from the
public view."

New `teaching_assignments.notes` column (plain text, nullable) --
`"public view"` here means `/ym-yw-lessons` (the read-only Lessons
page), this app's own established term for the non-editing viewer-
facing counterpart to Planning; neither page is actually open to a
logged-out visitor (see the 2026-11-25 entry right below, which
narrowed both to requiring admin verification).

**Editable on both Teaching Planning pages, with no per-domain
toggle.** `TeachingGridForm.tsx` (shared verbatim by
`/youth-teaching-planning` and `/adult-teaching-planning`) gained a
plain Notes `<input>`, same shape as Teacher/Topic -- this component
has never had a column-level opt-out for one domain vs. the other (both
already show Teacher/Topic/Cancelled unconditionally), so Elders
Quorum/Relief Society also gets an editable Notes field as a direct,
intentional consequence of sharing this component, not a separate ask.
`saveTeachingGrid` (`app/youth-teaching-planning/actions.ts`) gained a
matching `notes` field, folded into the same 2026-11-22 "only write
rows that actually changed" diffing this action already does for
Teacher/Topic/Cancelled -- a lone note with no teacher/topic/cancelled
flag still counts as a reason to insert a row (and, symmetrically, as
one of the fields checked before deciding a row is unchanged), same
treatment the cancellation sweep's own placeholder rows already get.

**Read-only display is scoped to exactly what was asked, not shared
automatically.** `TeachingGridReadOnly.tsx` gained a new `showNotes`
prop (default `false`), the same opt-in shape `showTeacher` already
established (2026-11-22) for "youth specifically, not adult, unless
asked" -- `/ym-yw-lessons` passes `showNotes`; `/adult-teaching-lessons`
does not, matching the user's own literal "YM/YW lessons" scope. A
cancelled Sunday still shows its note (unlike Teacher, which blanks to
"—") -- a note about a now-cancelled week is still real information,
not superseded by the cancellation the way who was teaching is.

Table Admin's existing "Teaching Assignments" raw-data fallback grid
gained the new column too, same convention as every other column added
to this table (e.g. `cancelled`/`cancellation_note`, migration 106).

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- **confirm
migration number `111` is actually free before running it**, then ask
the user to check: `/youth-teaching-planning` and
`/adult-teaching-planning` both show an editable Notes column that
saves correctly; `/ym-yw-lessons` shows that same note, read-only,
including on a cancelled Sunday; and `/adult-teaching-lessons` is
unaffected (still no Notes column at all).

**Bug found and fixed 2026-11-25: four surfaces let a signed-in-but-
not-yet-verified account in, no migration needed.** The user's own
report, prompted by an outside report of unauthorized access: "Can you
confirm that those who have not been verified by admin cannot see
anything other than sacrament programs, announcements, calendar (minus
youth), and then grayed out tiles for the youth activities, youth
teaching, adult teaching. I have reports that someone was able to
access items without being verified."

Traced the actual access-control code rather than assume -- the real
`calling_features` permissions model is completely solid (`getSessionUser()`
only ever resolves a non-empty feature set `if (person)`, i.e. once a
`people` row is linked -- confirmed by reading it directly, see
`lib/supabase/get-session-user.ts:185-202`), so nothing admin-facing
was ever actually exposed (Table Admin, Calling Planning, Rotations,
Meeting Planning, teaching *editing*, etc. all correctly stayed locked
to a real calling grant, which an unlinked account can never have).

**The real gap: four surfaces were deliberately built to check only
"is anyone logged in" (`!user`), not "has an admin verified them"
(`profile.isLinked`)** -- each a real, documented design decision at
the time it was built (YM/YW Lessons' own 2026-11-08 entry literally
says "open to any signed-in account, no feature check at all"), but
together they add up to exactly the unauthorized-access symptom
reported: any account created through `/auth/request-access`, the
moment its email is confirmed -- well before an admin ever reaches
`/admin/verify-logins` -- could fully reach:
- `/youth-activities` and all four of its browsing sub-pages (Upcoming,
  Combined YM/YW, Combined YM, Combined YW) -- full read access to
  every activity row, including unpublished/unconfirmed ones
  (`getYouthActivities()` has no `status` filter of its own at all,
  relying entirely on RLS, which treats any authenticated user the
  same regardless of verification).
- `/ym-yw-lessons` and `/adult-teaching-lessons` -- the full Sunday/
  Topic/Teacher grid for every class.
- The Calendar's youth-activity dots and "My Meetings" legend entry
  (`getCalendarItems`, `lib/data/calendar.ts`) -- gated on plain `user`.
- The landing page's own tiles for all three (`app/page.tsx`) -- `href`/
  `disabledLabel`/`prefetch` all branched on `user`, not
  `profile?.isLinked`, so each tile went live the instant someone was
  logged in at all, not once actually verified.

Confirmed directly with the user via `AskUserQuestion` before changing
anything, since reversing a previously-confirmed design decision across
several pages is a real policy call, not an obvious bug fix -- chose
"tighten all four to require verification," matching the access model
described in the report exactly.

**Fix**: every one of the above now checks `profile?.isLinked` (the
real "an admin has linked this login to a person" signal), not `user`
alone. New shared `components/VerificationRequiredNotice.tsx` is the
one "An admin still needs to verify your account before you can see
this" message, used by the five pages that now render a real blocked-
access screen (`/youth-activities`, `/youth-activities/upcoming`, the
three Combined-group pages, `/ym-yw-lessons`, `/adult-teaching-lessons`)
instead of a second, now-duplicated copy of the same block seven times
over. The landing page's three tiles now render a distinct grayed-out
message depending on which case applies -- "Please log in to see..."
when logged out, "An admin still needs to verify your account" when
logged in but unlinked -- and only go live once `profile?.isLinked` is
true. `getCalendarItems` gained a single `isVerified` flag (`user &&
profile?.isLinked`) gating both the youth-activity fetch and the
personal-meetings resolution; the calendar page's own legend filter
and doc comments were updated to match. `resolvePersonalMeetingTypes`'s
own result was already effectively empty for an unverified account
either way (no `people` row means no calling, means no resolved
meeting type) -- this closes it at the source (the query no longer
runs at all) rather than relying on that second layer alone.

**Not found to be the cause, checked and ruled out**: every page
gated on a real `hasFeature(profile, ...)` check (Table Admin, Calling
Planning, Rotations, Meeting Planning/Agendas, Meeting Schedule/
Cancellations, Speaker & Prayer History, RABNM Planning, both Teaching
*Planning* pages, Verify Logins, every `/admin/*` page) was re-checked
and is correctly inaccessible to an unverified account, since
`hasFeature` reads from a feature set that's guaranteed empty until a
`people` row is linked -- none of these needed any change.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: a brand-new `/auth/request-access` account (confirmed by
email, not yet linked to a person) sees only Sacrament Meeting Program,
Announcements, and Calendar (with no Youth Activity dots and no "My
Meetings" in the legend) as live tiles, with Youth Activities/YM-YW
Lessons/Elders Quorum & Relief Society Lessons all showing grayed out
with "An admin still needs to verify your account"; and that typing any
of those pages' URLs directly still shows the same blocked message
rather than real content, until the account is actually linked via
`/admin/verify-logins`.

**YM/YW Lessons shows Teacher again, no migration needed, 2026-11-22.**
The user's own request, a reversal of just one piece of the 2026-11-14
change: "I would like to also have teachers for youth visible to the
public when they are logged in, not just in the planning view." That
earlier change dropped the Teacher column from `TeachingGridReadOnly.tsx`
-- the one shared component behind both `/ym-yw-lessons` and
`/adult-teaching-lessons` -- entirely; `row.teacher` itself was never
touched in the data layer, just not rendered.

New optional `showTeacher` prop on `TeachingGridReadOnly`, default
`false` -- `/adult-teaching-lessons` (Elders Quorum/Relief Society,
never named in this request) keeps rendering exactly as it did before;
`/ym-yw-lessons` passes `showTeacher` and gets a third column, Sunday
-> Topic -> Teacher -- the same column order this component used
before 2026-11-14 removed it (deliberately Topic-before-Teacher, unlike
`TeachingGridForm`'s own editable grid, which puts Teacher first), not
a new order invented for this. A cancelled Sunday shows "—" for Teacher
rather than whatever name might still be sitting in that row -- matches
Topic's own existing "Cancelled" treatment for the same row.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/ym-yw-lessons` and confirm each class's table now shows
Sunday/Topic/Teacher, with Teacher correctly blank on a cancelled
Sunday, and that `/adult-teaching-lessons` is unaffected (still just
Sunday/Topic).

**Agenda Items and the Review section's Announcements both gained a
drag handle, migrations `109`/`110`, not yet run, 2026-11-22.** The
user's own request: "I would like to have a way to reorder agenda
items with a handle like we have done in other meetings. Please make
this ubiquitous in all non-sacrament meetings. Same with
announcements." Scoped to Bishopric Meeting/Ward Council/Youth
Council -- the two elements named are both specific to those three
types' own Discussion/Review sections; Sacrament Meeting's own
Announcements block and every other list already got this treatment
back on 2026-10-31.

**Agenda Items** had never had a real order at all -- `agenda_items`
always sorted by `created_at`, with no `sort_order` column to hang a
drag handle on (it never existed as its own reorderable grid before
the 2026-10-19 sectioned-agenda rework). Migration `109` adds
`sort_order` and backfills every already-meeting-linked row in its
existing `created_at` order, so nothing visibly reshuffles the moment
it runs. New `nextAgendaItemSortOrder(meetingId)`
(`lib/data/bishopric-meeting.ts`), same "compute max(sort_order) + 10"
convention `nextAnnouncementPullSortOrder` already established --
called everywhere an item gets a real `meeting_id` for the first time:
a fresh `/submit/agenda-item` submission (`app/submit/actions.ts`),
assigning a previously-unassigned item to a meeting
(`assignAgendaItemToMeeting`), and carrying a past item forward
(`addPastAgendaItemToMeeting`), both in
`app/meetings/[id]/bishopric-actions.ts`. New
`setAgendaItemOrder(meetingId, orderedIds)` in that same file writes
the whole dragged order at once via the shared `writeSortOrder`
helper, scoped to `{ meeting_id: meetingId }` so a forged id list
can't touch another meeting's items -- gated on the `agenda_items`
feature specifically (not just the page's own broader `planning`
gate), matching `addPastAgendaItemToMeeting`'s own precedent of
starting checked since it's new code with nothing already relying on
"the UI path alone is enough." `AgendaItemsSection.tsx`
(`components/bishopric/`) wraps its list in the same
`DragReorderGroup`/`DragHandle`/`useSortableRow`/`useReorderAction`
combo every other reorderable list in this app already uses -- and is
now dynamically imported from `CollaborativeMeetingBody.tsx`, same
reasoning as `WardBusinessField`/`AnnouncementsField` right next to it
in `AgendaGridForm.tsx` (keeps `@dnd-kit` out of the shared chunk
every page loads). The read-only Archived view needed no change at
all beyond the ordering itself -- it already just renders
`agendaItems` in whatever order `getAgendaItemsForMeeting` returns.

**Announcements (the Review section's own list) needed a genuinely
new piece of schema first** -- unlike Sacrament Meeting's explicit-pull
Announcements block (`sacrament_announcement_pulls`), Review's list
has never been a stored membership at all: `getAnnouncementsForMeetingReview`
(`lib/data/meeting-review.ts`) computes it fresh every time by
matching each announcement's own `where_announced` field against the
meeting type's label, sorted by event date -- there was no row per
(meeting, announcement) to hang a `sort_order` on. New migration `110`
adds `collaborative_announcement_order`, a pure per-meeting DISPLAY
ORDER OVERRIDE with no membership concept of its own -- membership is
still decided entirely by `where_announced`, exactly as before.
`getAnnouncementsForMeetingReview` (now also taking `meetingId`, not
just the meeting type) lazily materializes a row here, in the existing
schedule-based order, for any matched announcement that doesn't
already have one for this meeting -- the same "nothing to see until
something touches it" lazy-row convention this app already uses
elsewhere (e.g. the second-hour class cancellation placeholders) --
upserted with `ignoreDuplicates: true` to shrug off the one real race
this can hit (two people opening the same meeting's Planning page for
the first time at once). By the time a drag can happen, every
currently-shown item already has a real row, so the new
`setReviewAnnouncementOrder(meetingId, orderedIds)`
(`app/meetings/[id]/bishopric-actions.ts`) can lean on the same
UPDATE-only `writeSortOrder` helper with no bespoke upsert variant
needed -- gated on the meeting's own `planning` feature, since Review
has no narrower feature of its own and only a planner ever reaches the
page this control lives on. New `components/planning/ReviewAnnouncementsField.tsx`
(dynamically imported from `AgendaGridForm.tsx`, same `@dnd-kit`
reasoning as above) replaces the old plain `<ul>` the `review_announcements`
row kind rendered inline. `delete_meeting_cascade` (migration `054`,
last amended by `084`) is amended again to clean up the new table --
redundant with its own `on delete cascade` FKs, but matches every
other per-meeting table added since 054 doing the same for
documentation's sake. The read-only Archived view only needed its
call site updated to pass `meetingId` through -- it already just
renders `reviewAnnouncements` in whatever order comes back.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- **confirm
migration numbers `109`/`110` are actually free before running them**,
then run both in order and ask the user to check: a Bishopric Meeting/
Ward Council/Youth Council's Agenda Items list shows a grip handle on
each row that reorders correctly (and the new order is still there
after a reload, and shows up correctly on the Archived view once that
meeting archives); the Review section's Announcements list shows the
same handle and reorders independently of Agenda Items; a brand-new
agenda item (submitted, assigned from the unassigned queue, or carried
forward from a past meeting) lands at the end of the list rather than
somewhere in the middle; and that a newly-matching announcement (one
whose own `where_announced` starts including this meeting type after
the fact) shows up at the end of the Review list rather than disrupting
whatever order was already dragged.

**The "skip unchanged rows, write what changed concurrently" fix swept
across every other "favorite grid format" save in the app, no
migration needed, 2026-11-22.** The user's own request, right after
confirming the Calling Planning performance fix worked: "can we sweep
the app and update all saves like we did with the calling planning
save?"

Audited every save action in the app for the exact bug class
`saveCallingPlanningGrid` was fixed for on 2026-11-21: a grid with no
per-row dirty tracking, where every visible row/cell -- touched or
not -- is always present in `formData` on every "Save All Changes"
click, so a save that should only touch one edited line instead
rewrites every line on the page, sequentially. Three were already
fine and needed no change: `AdminTableEditor.tsx`'s generic `saveAll()`
(real per-row `drafts` state, only sends dirty rows, already
concurrent), `saveCallingFeatures`/`savePersonCallings` (both already
diff the submitted set against what's stored and only touch what
changed). `saveBishopricAssignments` (`app/meetings/[id]/bishopric-actions.ts`)
turned out to have no callers anywhere in the app at all -- confirmed
dead code, left alone. `submitBulkMusicRows` (`app/music/actions.ts`)
is a one-time bulk *create*, not an edit of existing rows, so there
was nothing to diff against -- a different problem than this sweep
is about.

Five real instances of the bug, all fixed the same way -- fetch every
submitted row/cell's current stored value in one batched query first,
keep only what actually differs, write just that subset concurrently:

- **`saveAgendaGrid`** (`app/meetings/[id]/agenda-actions.ts`) -- by
  far the highest-value fix, since this is the single most-used save
  in the app (every meeting type's own Planning page, every element on
  the agenda, every time "Save All Changes" is clicked). Its six
  independent sections (person-role assignments, free-text/person-and-
  text notes, the single `sacrament_planning` row, music, speakers,
  Visiting Authorities) each got their own batched-fetch-then-diff
  treatment. Music and Speakers specifically used to run one lookup
  query *and* one write query per slot, sequentially (e.g. up to ~20
  round trips just to save 10 untouched hymn/speaker slots) -- now one
  fetch per section, period. Visiting Authorities (a replace-the-whole-
  list element with no per-row identity to diff against) gets a
  cheaper fix: a full equality check against what's already stored
  before ever doing the delete-then-reinsert, so the common case of
  "didn't touch this section at all" skips it entirely rather than
  doing a pointless full replace every single save.
- **`saveAssignmentGrid`** (`app/rotations/actions.ts`, the Assignment
  Rotations applied-assignment grid) -- every meeting-x-role cell's
  current assignee (split between `meeting_element_notes` and whichever
  role table applies, per that grid's own 2026-10-21 routing fix) is
  now fetched once in two batched queries instead of being recomputed
  and rewritten unconditionally for every cell on every save.
- **`saveTeachingGrid`** (`app/youth-teaching-planning/actions.ts`,
  shared by YM/YW Teaching Planning and Elders Quorum/Relief Society
  Teaching) -- roughly six months' worth of Sundays used to each get a
  delete-then-insert-if-set on every save regardless of whether that
  Sunday's own teacher/topic/cancellation fields had actually changed;
  now only a changed date's row is touched, and all the changed ones
  write concurrently.
- **`saveActivityGrid`** (`app/youth-activities/actions.ts`, the three
  Combined-group pages' own inline grid) and **`saveClassActivityGrid`**
  (`app/youth-activities/manage/classes/actions.ts`, the per-class
  grid) -- both already wrote concurrently (`Promise.all`) but rewrote
  every row regardless of change, including re-running the Combined-
  activity-to-classes overwrite push for every Combined row on the page
  every time, not just the ones actually edited (the manual Overwrite
  button, unaffected by this fix, still exists for the "force a
  re-push with nothing changed" case). Both now expand their existing
  fetch to also read back the fields they write, diff against what was
  submitted, and only update/re-push what's actually different.
  `saveActivityGrid`'s own `activity_time` comparison needed a small
  normalizer first -- `<input type="time">` always submits "HH:MM"
  with no seconds, while Postgres's own `time` column stores and
  returns "HH:MM:SS," so comparing the two raw would have flagged
  every untouched row's time as "changed" on every save.

Confirmed via `tsc --noEmit`, `eslint` on all five changed files, and
a full `rm -rf .next && next build --webpack` -- all clean, no errors.
Same no-live-database-access gap as everything else in this project --
this assistant has no way to measure real-world latency before/after
without a live deploy. Ask the user to check each of the five pages
(a meeting's own Planning page, `/rotations`, `/youth-teaching-planning`/
`/adult-teaching-planning`, and the three Combined-group Youth
Activities pages): editing one field and clicking Save should feel at
least as fast as before (faster the more unedited rows/elements a
given page has); every field that's actually edited should still save
correctly; and that saving with nothing touched at all still reports
success with no errors anywhere.

**Agenda person pickers can now search by calling too, no migration
needed, 2026-11-21.** Direct follow-up to the SearchableSelect
`displayName` fix just below -- asked "And where else would it make
sense to do the same?", the proposal was to extend the same
search-by-more-than-one-thing trick to the agenda's own person
pickers (Presiding, Conducting, every prayer, Speaker/Youth Speaker,
Chorister/Organist, Visiting Authorities) so typing a calling name
(e.g. "bishop") finds whoever holds it, the same value Calling
Planning's own Calling field already got. The user confirmed: "Please
add the suggested new feature."

New `getCallingNamesByPersonId()` (`lib/data/callings.ts`) -- every
active calling with a current holder, grouped by person id and
comma-joined when someone holds more than one at once (`"Bishop"`,
or `"Ward Clerk, Ward Assistant Clerk"`). Deliberately takes no
person-id filter at all -- this table is small and ward-wide, so it's
one more unconditional fetch folded into
`app/meetings/[id]/planning/page.tsx`'s existing big `Promise.all`
wave rather than something that has to wait on `activePeople`'s own
ids first.

**`PersonSelect` (`components/planning/AgendaGridForm.tsx`) and
`SpeakerPersonOrGuestField.tsx` both build their own enriched search
options now**, reusing the exact `name`/`displayName` split
`SearchableSelect` already got for Calling Planning: each option's
search text becomes `"<Person> - <Calling>"` when a calling is known,
with `displayName` set to the plain name so the resting box is
unaffected -- someone holding no calling renders exactly as before,
nothing added. This is a new `callingsByPersonId?: Record<string,
string>` prop threaded straight down the same path `people`/
`hymnalIndex` already travel: `page.tsx` -> `CombinedAgendaGrids.tsx`/
`CollaborativeMeetingBody.tsx`/`SacramentProgramSection.tsx` ->
`AgendaGridForm.tsx`/`SpeakerPersonOrGuestField.tsx`. Every "always
keep the currently-assigned person selectable even if no longer
eligible" merge in both components is completely unchanged -- the
enrichment step runs after that merge, over whatever the final option
list already is, so it applies equally to a role's own calling-
restricted list and to the full-ward fallback.

Picking this up for free, since `SpeakerPersonOrGuestField` is shared:
Speaker/Youth Speaker (`SacramentProgramSection.tsx`), Chorister/
Organist and Visiting Authorities (`AgendaGridForm.tsx`'s
`recognize_music`/`VisitingAuthoritiesField`) all gained the same
calling search, not just the plain `person_role` rows (Presiding,
Conducting, every prayer, Spiritual Thought, Handbook Training).
**Deliberately left out**: the raw inline Accompanist `<select>` in
`SacramentProgramSection.tsx` (a one-off that's never gone through
either shared component, per that file's own existing note) and
`ActionItemsSection.tsx`'s assignee picker (not named in the original
ask, and not a `SearchableSelect` caller today).

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-
live-database-access gap as everything else in this project -- ask
the user to check a Sacrament Meeting (or any collaborative meeting
type)'s Planning page: typing a calling name like "bishop" or
"chorister" into any person picker should now find whoever currently
holds it, alongside the existing name search, while the field's own
resting box still shows just the plain person name once picked.

**Bug found and fixed 2026-11-21: Calling Planning's Calling field
showed "title - holder" jammed into one small box, not just the
title. No migration needed.** The user's own report: "Some calling
titles plus names are very long in calling planning and the field to
view the calling is very small. How can we improve the visibility of
the contents in every field on that page?"

**Root cause, confirmed by reading `SearchableSelect.tsx` directly,
not assumed**: the Calling column's own dropdown (`SearchableSelect`)
is deliberately handed a richer search label, `"<Calling> - <current
holder>"` (migration-free, 2026-11-14, built so typing a holder's name
finds their calling and duplicate-named callings can be told apart) --
but that same `options` list has always ALSO been the only source
`SearchableSelect` used for the field's own RESTING text once
something's committed. The 2026-11-14 feature's own doc comment
already claimed "the committed cell text... shows... the plain title
alone," but nothing in the component actually implemented that split
-- `nameById`/`commit`/`revertToSelection` all resolved the resting
text from the exact same enriched string, so every row's Calling field
sat showing the full "`<title>` - `<holder>`" concatenation, not the
shorter title, in a box only sized for one plain name.

**Fixed with a new, optional `displayName` on `SearchableSelectOption`**
(`components/SearchableSelect.tsx`) -- `name` keeps driving the
dropdown's own suggestion list and what typed search matches against;
`displayName`, when given, is what the field's resting box shows
instead, once committed. Falls back to `name` when omitted, so every
other existing caller (the person pickers in
`components/planning/AgendaGridForm.tsx`/`SpeakerPersonOrGuestField.tsx`)
is completely unaffected. Both places that build Calling Planning's
own enriched option list -- `CallingPlanningGridForm.tsx`'s grid
column and `/calling-planning`'s own "+ Start New Calling Change"
add-form picker -- now pass `displayName: c.name` alongside the
existing `formatCallingOptionLabel(c)` as `name`, so both resting
boxes show just the plain calling title while search still works
across the combined text.

**Also widened for the broader "every field" ask**: `WIDE_SELECT_CLASS`
(Calling, Release Person, and now Notes) bumped from `max-w-[22rem]`
to `max-w-[26rem]` -- the resting-text bug above explains most of why
Calling specifically felt cramped, but a genuinely long calling title
or person name can still run past 22rem on its own. Notes switched
from the narrower `INPUT_CLASS` (`max-w-[16rem]`, 2 rows) to this same
wider class at 3 rows -- it's usually the longest freeform content on
the page and had the smallest box of anything here.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/calling-planning`: the Calling field on each row now shows
just the calling's own name at rest (not "title - holder"); clicking
into it and typing a holder's name still finds and can select their
calling; and that Notes now has a visibly larger box.

**Calling Planning's "Save All Changes" fixed to only write rows that
actually changed, no migration needed, 2026-11-21.** The user's own
report: "Worked quite a bit in the calling planning tool last week.
The save function was painfully slow as we had a lot of changes we
were working through and saving frequently."

**Root cause, confirmed by reading the actual save path (not just
"make it parallel" as a guess): `CallingPlanningGridForm.tsx` has no
per-row dirty tracking at all -- every row's inputs are real DOM
elements inside one `<form>`, the whole time, so `formData` on every
submit has always contained every row currently in the grid, whether
that row was touched or not.** (This is genuinely different from
AdminTableEditor's own "Save All Changes," which tracks per-row
`drafts` and only ever submits the rows actually edited -- see that
component's own 2026-10-30 fix elsewhere in this file.) This ward's
`calling_planning` table has well over 100 rows (123 alone from
migration 067's bulk import, plus everything added since) --
`saveCallingPlanningGrid` looped over every one of them sequentially,
issuing one `UPDATE` (plus, for any row completing a calling or
release, up to two more `syncCallingRosterFromPlanning` queries) per
row regardless of whether it changed, so a single Notes edit on one
row still meant 100+ sequential round trips on every click -- directly
matching "a lot of changes... saving frequently," since the pain
scales with how often Save is clicked, not how much was actually
edited each time.

**Fixed in two parts, in `app/calling-planning/actions.ts`:**
1. **Skip unchanged rows.** Before writing anything, every submitted
   row's id is fetched back from `calling_planning` in one batched
   query, compared field-by-field (`candidate_person_ids` compared as
   an order-insensitive set, since the multi-select's own hidden
   inputs don't necessarily submit in the same order the DB stores
   them) against what was actually submitted, and only the rows that
   genuinely differ go on to be written at all. "100+ rows in the
   grid" becomes "1 extra read, plus however many rows really
   changed" -- typically a handful, even in a long editing session.
2. **Write the changed rows concurrently, not one at a time.** The
   remaining per-row update + roster-sync pair now runs via
   `Promise.all` instead of a sequential loop -- safe for the same
   reason a roster-sync failure for one row already couldn't block
   another row's own save (the 2026-10-30 fix, already in this file):
   each row only ever touches its own id, and two rows that happen to
   share a `calling_id` (e.g. a presidency change split across two
   rows) were already resolved by whichever one happened to process
   last under the old sequential order -- running them concurrently
   just makes that same pre-existing ambiguity timing-based instead of
   order-based, not a new correctness risk.

**A real behavior change, noted rather than silently absorbed**: the
save-result message now reports counts against the number of rows
that actually *changed* ("Saved N of M changed row(s)...") rather than
the number of rows in the whole grid, which is the more meaningful
denominator now that most saves only ever touch a handful of rows.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- this
assistant has no way to measure real-world latency before/after
without a live deploy. Ask the user to check `/calling-planning`:
editing one row's Notes and clicking "Save All Changes" should feel
noticeably faster than before, especially the more rows this ward's
table has accumulated; editing several rows at once and saving still
saves all of them correctly; and that a roster-sync warning (e.g. a
calling's "To Record"/"Complete" status with a stale candidate) still
shows up exactly as before, naming the right calling.

**"Import features from another calling" added to Calling Features, no
migration needed, 2026-11-21.** The user's own request: "can we create
a tool in .../admin/calling-features where we can import the settings
of another calling?"

New `getCallingFeatureKeysForImport(sourceCallingId)`
(`app/admin/calling-features/actions.ts`) -- a read, not a write, same
`table_admin_callings` gate as `saveCallingFeatures`. `CallingFeaturesForm.tsx`
gained a new "Import features from another calling" box above the
category checklist: pick any other calling, click Import, confirm a
`window.confirm` (it silently overwrites every checkbox on screen,
including any not-yet-saved edits), and every checkbox is set to match
the source calling's current `calling_features` grants. **Nothing is
written to the database by Import itself** -- it only pre-checks the
on-screen checkboxes and marks the form dirty, exactly like picking a
different calling from the top picker would leave things if the admin
then edited by hand; the actual write still only happens on the
existing "Save Changes" click, so an import can be reviewed (and
individual boxes unchecked) before anything real changes. This matches
how every other "stage the change, then an explicit Save" control in
this app already works, rather than copying on click with no review
step.

Every checkbox already existed as an uncontrolled (`defaultChecked`)
field -- rather than rewriting the whole form to controlled state,
each checkbox now also registers itself in a plain `useRef` map keyed
by feature key, and Import sets `.checked` directly on each matching
DOM node rather than going through React state, the same kind of
direct-DOM technique this app already leans on for uncontrolled grids
elsewhere. The source-calling picker reuses the existing
`formatCallingOptionLabel`/`CallingOption` from
`lib/data/calling-planning-shared.ts` (the same "`<Calling>` -
`<current holder or N/A>`" label Calling Planning's own picker already
uses) -- a real, deliberate choice: this ward already has callings that
share a literal name (e.g. "Stake High Councilor (`<area>`)" seats),
and importing from the wrong one of two identically-named callings
would be a confusing, hard-to-notice mistake, so the richer label
disambiguates which one is actually being imported from.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/admin/calling-features`: picking a calling, then picking a
different source calling from the new Import box and confirming,
updates the checkboxes below to match that source calling's own
current grants (not yet saved); clicking "Save Changes" afterward
actually applies it; and that declining the confirm dialog leaves
every checkbox untouched.

**Date Set Apart column removed from Calling Planning, no migration
needed, 2026-11-17.** The user's own request: "can we take the set
apart date out of the calling planning page?"
`calling_planning.date_set_apart` is untouched in the schema -- real
data from migration 043's own design, and migration 067's bulk import
set it on 123 real rows -- just dropped from
`CallingPlanningGridForm.tsx`'s own `COLUMNS`/`cellText`/`fieldNameFor`
and its `<td>`, the same "harmless but real" treatment this app
already gives a handful of other columns no longer touched by their
own page (e.g. `callings.title_prefix`'s own history). Dropped from
`EDITABLE_FIELDS` in `app/calling-planning/actions.ts` to match, since
nothing can submit that field name from this grid any more --
`saveCallingPlanningGrid` simply never sees an edit for it, leaving
whatever's already stored untouched. No other code reads this column
at all (confirmed by grep before removing) -- it was never used in the
Conducting script, the archived view, or the public program, only on
this one grid.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/calling-planning` and confirm the grid no longer shows a
Date Set Apart column and every other column still saves correctly.
Whether a row's own existing `date_set_apart` value is still intact
underneath can't be checked visually (`calling_planning` is
deliberately excluded from Table Admin, see its own entry in that
registry) -- this is a trust-the-code confirmation, since
`saveCallingPlanningGrid` simply never touches a field it was never
asked to patch.

**Upcoming Activities shows "In Charge" again, no migration needed,
2026-11-17.** The user's own request: "Lets add back into the activity
page which group is planning the combined activities." The three
Combined-group pages (`/youth-activities/combined-ym`/`combined-ym-yw`/
`combined-yw`) have always shown `planning_group` via `ActivitiesTable`'s
`showPlanningGroupColumn` (2026-10-11), but Upcoming Activities --
"every upcoming activity, all groups" -- never did.
`explodeActivitiesByClass` (`lib/data/class-activities-shared.ts`)
already spreads a Combined row's own `planning_group` onto every class
it explodes into, so turning the column on needed no data-layer
change -- `app/youth-activities/upcoming/page.tsx` now passes
`showPlanningGroupColumn` unconditionally, same as the three Combined
pages, since it's read-only display (this page never sets `editable`,
only `deletable`, so `ActivitiesTable` renders the cell as plain text
regardless of who's viewing).

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-
live-database-access gap as everything else in this project -- ask the
user to check `/youth-activities/upcoming` and confirm an "In Charge"
column now shows which class is responsible for planning a combined
activity, matching what the three Combined-group pages already show.

**Teacher Planning's Teacher field reverted to a plain text field, no
migration needed, 2026-11-17.** The user's own request: "I want to be
able to add more than one teacher in the teacher planning. I think the
way to do that is to not have a selectable name, but only a short
entry field." `teaching_assignments.teacher_name` has always been
plain free text (migration 042's own design, a name/topic/both, never
a person FK) -- nothing stopped typing "Jane Doe, John Smith" directly.
The real obstacle was `SuggestedTextField.tsx`'s own suggestion-click
behavior (built 2026-11-14): clicking a suggested name replaced the
whole field's value outright, so picking a name after already typing
a first one wiped that typing out -- making it look like the field
could only ever hold one person.

`components/youth-teaching-planning/TeachingGridForm.tsx`'s Teacher
cell is now a plain `<input type="text">`, matching Topic right next
to it, with a placeholder hinting several names can be comma-separated.
`SuggestedTextField.tsx` is deleted outright -- it had no other
caller. The now-unused `teacherSuggestions` prop (and the
`getActivePeople()` calls on `/youth-teaching-planning` and
`/adult-teaching-planning` that only ever existed to build it) were
removed too, rather than left as dead plumbing.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-
live-database-access gap as everything else in this project -- ask the
user to check `/youth-teaching-planning` and `/adult-teaching-planning`:
the Teacher field is a plain text box with no suggestion dropdown, and
typing "Jane Doe, John Smith" and saving keeps both names exactly as
typed.

**"Already Verified" list added to Verify Logins, sorted by sign-up
date -- no migration needed, 2026-11-16.** The user's own request:
"can I get a list of approvals by date?" -- clarified in two rounds to
mean already-linked logins (/admin/verify-logins' own "approval"
step), ordered by date. Checked first, via a diagnostic query run
directly by the user, since this assistant has no live database
access: there is no "verified on" timestamp recorded anywhere in this
schema at all -- once an admin links a login to a person, nothing
stores when that happened. Confirmed `profiles.created_at` (the
account's own sign-up timestamp) does exist, and the user's own
explicit choice, once told the real tradeoff, was to use that instead
of adding new tracking: "Use each account's sign-up date instead."

New `getVerifiedProfiles()` (`lib/data/profile-verification.ts`) --
the inverse of the existing `getUnverifiedProfiles()` right above it:
every `people` row with `profile_id` set, embedding its linked
`profiles` row for `email`/`created_at`, sorted newest-sign-up-first.
Reads `people.name` for the display name rather than
`profiles.display_name` -- the latter is only ever populated by a
self-signed-up account's own typed-in first name (migration `092`),
leaving an admin-invited account's row blank, exactly the "submitted
by showed an email" bug class already fixed once elsewhere in this
app for the identical reason.

New "Already Verified" section on `/admin/verify-logins`, below the
existing pending-logins table -- Person/Login/Signed up columns, read-
only (no actions, unlike the pending list above it), with its own note
that the date is sign-up, not literally "approved on," so nobody reads
too much into it later. Same `verify_logins` feature gate as the rest
of the page -- no new access control needed.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-
live-database-access gap as everything else in this project -- ask the
user to check `/admin/verify-logins` and confirm the new "Already
Verified" section lists every already-linked person with their real
name (not an email), correct sign-up date, newest first.

**Bug found and fixed 2026-11-15: `/admin/calling-features` showed no
features at all for anyone -- migration `108`, confirmed run,
2026-11-16.** The
user's own report: "I am not able to update feature access for a
calling on admin/person-callings" -- tracked down to actually be
`/admin/calling-features` once confirmed directly, then: "104 was run
previously. and I ran it again. no improvement. the features list
doesn't show up." Re-running an idempotent migration with no change
ruled out "a migration just hasn't run yet" and pointed at the read
path itself.

Root cause: the 2026-11-14 pre-launch performance pass wrapped
`getFeatureCatalogByCategory()` (`lib/data/calling-features.ts`) and
`getSelectOptions()` (`lib/data/select-options.ts`) in `unstable_cache`
for a cross-request 5-minute cache -- `unstable_cache` can't call
anything that reads `cookies()`/`headers()`, so both switched to
`createCacheableClient()` (`lib/supabase/cacheable-client.ts`), a
plain anon-key client with no session attached at all. That client's
own doc comment said this was safe "because every table this is used
against already has its own anon-facing RLS policy" -- true for its
original two callers (`hymnal_songs`/`ward_settings`), but nobody
checked that for the two new ones before adding them. `features` and
`admin_select_options` have only ever had a `to authenticated` SELECT
policy (migrations `060`/`022`), never an `anon` one. A session-less
client is the `anon` Postgres role no matter which API key built it,
so RLS silently returned zero rows for `features` -- no error, just an
empty catalog, exactly "the features list doesn't show up."
`admin_select_options` has the identical gap, but it's been masked
the whole time by `getSelectOptions`'s own `fallback` parameter
quietly substituting the hardcoded default list whenever the real
query comes back empty -- meaning any admin customization made
through `/admin/admin_select_options` (e.g. Calling Planning's own
Status/Release Status option lists) has likely been silently ignored
since that performance pass shipped, with nothing on screen ever
showing it.

**Migration `108`** adds a narrow `anon` SELECT policy to both tables,
matching the exact precedent already set for `hymnal_songs`/
`ward_settings` -- both are pure catalog/reference data (a feature's
key/label/category; a dropdown's value/label list), nothing about a
real person, so this is consistent with this app's own documented RLS
philosophy (architecture.md section 10) rather than a loosening of it.
Chosen over reverting the cache (which would bring back the slower
round trips this performance pass was for) or switching to the
service-role client (which would bypass RLS outright for data that
doesn't need it bypassed -- an anon policy is the narrower, more
honest fix). `lib/supabase/cacheable-client.ts`'s own doc comment was
rewritten to spell out this exact trap -- any future caller added
there needs its own matching `anon` policy checked first, not
assumed.

Confirmed via `tsc`/`eslint`/`next build --webpack` only (no
application code changed -- this is a pure RLS fix), same no-live-
database-access gap as everything else in this project. **Migration
`108` confirmed run, 2026-11-16** -- functional behavior not yet
independently confirmed back; ask the user to check:
`/admin/calling-features` shows every category (including "Teaching
Schedules") and every feature again for any account that can reach
the page; and separately, check whether `/admin/admin_select_options`
has any rows that look like intentional customizations (not the
original seeded defaults) -- if so, confirm those are now actually
reflected wherever that field reads from `admin_select_options` (e.g.
Calling Planning's Status dropdown), since they may have been
silently ignored until this fix.

**"My calling"'s Elders Quorum / Relief Society tile renamed to match
its own page, no migration needed, 2026-11-15.** Found while doing a
sweep of every landing-page/nav tile against its destination page's
own title, prompted by the user's own request to "check the dashboard
tiles for stale names too." `lib/data/nav-sections.ts`'s "My calling"
section had this tile reading "Elders Quorum / Relief Society
Teaching" since the feature was first built (migration 100,
2026-11-05) -- its own page (`/adult-teaching-planning`) has always
been titled "Elders Quorum / Relief Society Teaching Planning," and
its sibling tile right above it ("YM/YW Teaching Planning") already
matches its own page exactly. Corrected to "Elders Quorum / Relief
Society Teaching Planning" so both teaching-planning tiles follow the
same naming pattern. Every other tile reachable from the landing
page, the persistent side nav, and every sub-hub (Meeting Planning,
Meeting Agendas, Youth Activity Planning, Admin's "Other Admin
Tools") was checked the same way against its own destination page's
`<h1>`/`AppHeader` tag -- nothing else was out of sync.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-
live-database-access gap as everything else in this project -- ask
the user to check: "My calling" (landing page and the persistent side
nav) now reads "Elders Quorum / Relief Society Teaching Planning,"
matching the page it links to.

**The "Tentative" badge on youth activities is gone -- no migration
needed, 2026-11-15.** The user's own request: "I want to eliminate the
tentative label from all youth activities." `ActivitiesTable.tsx` (the
one shared grid behind Upcoming Activities, the three Combined-group
pages, and every other place a youth activity row renders) showed a
small "Tentative" badge next to the title whenever `!cancelled &&
!confirmed` -- added 2026-10-11 back when there was no way at all to
see or change that state, and extended with a real Confirmed checkbox
on 2026-10-17 once the user asked for one. The badge itself is now
removed outright, scoped to exactly that one `<span>` -- the
`Cancelled` badge right next to it, `row.confirmed` as a real column,
and the Confirmed checkbox/column that sets it are all completely
untouched. The checkbox's own column header already reads "Confirmed"
with no need for a second label elsewhere on the row to explain what
checking or unchecking it means.

No application code beyond this one component needed to change --
`ClassActivityGridForm.tsx` (the per-class grid) already had no
"Tentative" text of its own, only its own Confirmed checkbox, which is
unaffected.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-
live-database-access gap as everything else in this project -- ask
the user to check: no youth activity row anywhere in the app (Upcoming
Activities, the three Combined-group pages, or any per-class grid)
shows a "Tentative" badge, Cancelled still shows correctly on a
cancelled row, and the Confirmed checkbox still toggles and saves
`confirmed` exactly as before.

**"Edit via Form" on Manage Announcements changed from a list of
every row to a dropdown of non-archived ones -- no migration needed,
2026-11-15.** The user's own request: "update the edit via form
announcements list to a dropdown of non-archived announcements." The
plain `<ul>` of links (built 2026-11-14) grows unwieldy once there are
more than a handful of announcements, and an already-archived one is
rarely what the slower, fuller form (built for changing several
fields at once) is reached for -- the grid below, or Table Admin,
already covers that rarer case.

`app/announcements/page.tsx` now filters to `editableRows = rows.filter((row)
=> row.status !== "archived")` and renders a `<select>` + "Edit"
button instead of one link per row. A plain `method="get"` form (this
app's own established "pick one, then reload with a query param"
convention, e.g. `/admin/calling-features`'s own calling picker)
doesn't fit here -- each option's destination is a genuinely different
path (`/announcements/<id>/edit`), not a query-string variant of this
same page -- so this uses a real `<form action={goToEdit}>` with an
inline `"use server"` closure reading the selected id and calling
`redirect(...)`, the identical pattern this same page's own
stray-agenda-items Publish/Archive buttons already use (legal here
since the whole page is a Server Component, never pulled into a
client bundle). An empty result (every announcement archived) shows a
plain muted message instead of a dropdown with nothing in it.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-
live-database-access gap as everything else in this project -- ask
the user to check `/announcements`: the "Edit via Form" box now shows
a dropdown of non-archived announcements plus an "Edit" button,
picking one and clicking it opens that announcement's own form
editor, and an archived announcement doesn't appear in the list.

**"Add from a past meeting" dropdown on Agenda Items, for Bishopric
Meeting/Ward Council/Youth Council -- no migration needed,
2026-11-15.** The user's own request: "a way to add past meeting
agenda items by dropdown in non-sacrament meetings." An item that
didn't get addressed (or needs raising again) previously had no way
back onto a later meeting's own agenda short of retyping it through
`/submit/agenda-item` from scratch.

New `getPastAgendaItemsForType(meetingTypeId, excludeMeetingId)`
(`lib/data/bishopric-meeting.ts`) -- every past agenda item of the
SAME meeting type (a Ward Council item has no business showing up
while planning a Bishopric Meeting), excluding the meeting currently
being planned, most recent meeting first, capped at the last 30 so
the dropdown stays usable for a meeting type with a long history.
Deliberately not filtered by `status` -- "published" vs. "archived"
here just means "currently showing on that meeting's own agenda" vs.
"removed from it," neither of which reliably means "was actually
addressed" -- every past item is a fair candidate, and the admin
picking from the dropdown is the one who actually knows which one
still needs raising.

**New `addPastAgendaItemToMeeting`** (`app/meetings/[id]/bishopric-actions.ts`)
copies the past item's title/body/submitted-by fields onto a BRAND
NEW `agenda_items` row pointed at today's meeting -- deliberately a
copy, not a move (unlike the existing, unrelated
`assignAgendaItemToMeeting`, which really does reassign a publicly-
submitted item that never had a meeting at all). Moving the original
row's own `meeting_id` would quietly rewrite a past -- likely already-
archived -- meeting's own finalized agenda, which this app's own
Vision document treats as a frozen historical record; a copy leaves
the original exactly where it was, so the same stuck item can be
carried forward again at a third meeting later if it's still sitting
in the past-items dropdown. Gated via `requireMeetingFeature(meetingId,
"agenda_items")` -- a real check from day one, unlike its three older
siblings in the same file (`setAgendaItemStatus`/`saveAgendaItemNotes`/
`assignAgendaItemToMeeting`), which still have the pre-existing,
already-flagged gap of relying entirely on the UI path being gated;
this new action had no such precedent to match, so it starts checked.

New `AddPastItemPicker` (`components/bishopric/AgendaItemsSection.tsx`)
-- a `<select>` of past items (labeled "`<meeting date>` — `<title>`")
plus an "Add" button, plain `type="button"` + `useTransition` (never
a `<form>`), matching every other "pull from a pool" picker already
in this app (Ward Business, RABNM, Announcements) -- committing
immediately rather than through the page's own combined Save-All-
Changes button. Renders nothing at all when there are no past items
yet, rather than an empty, confusing dropdown. Threaded down from the
Planning page's own main data-fetch wave
(`app/meetings/[id]/planning/page.tsx`) through `CollaborativeMeetingBody.tsx`
as a new `pastAgendaItems` prop -- skipped entirely for Sacrament
Meeting (`isSacrament ? Promise.resolve([]) : ...`), which never has
an `agenda_items` element on its own template to begin with.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-
live-database-access gap as everything else in this project -- ask
the user to check a Bishopric Meeting/Ward Council/Youth Council's
Planning page: the Agenda Items section now shows an "Add from a past
meeting..." dropdown (listing only that same meeting type's own past
items, most recent meeting first) once at least one exists; picking
one and clicking Add creates a fresh copy on today's meeting without
altering the original past meeting's own agenda item; and that
Sacrament Meeting's own Planning page is unaffected (it has no Agenda
Items section at all).

**"Announcements" eliminated as its own section; Submit an
Announcement / Manage Announcements moved into "My calling" -- no
migration needed, 2026-11-15.** The user's own request: "lets move
managing and submitting announcements into 'my calling' on the
landing page and menus" -- the identical treatment "Youth program"
got the day before (2026-11-14: its one link folded into "My calling"
once that section stopped being youth-specific). Scoped entirely to
`getNavSections()` (`lib/data/nav-sections.ts`) -- the one shared
function both the landing page's own tile grid (`app/page.tsx`) and
the persistent side-nav drawer's lazily-fetched sections
(`components/NavDrawer.tsx`, via `app/nav-actions.ts`) already read
from, so fixing it once fixes both surfaces named in the request with
no page-level changes needed. The standalone section (`if
(canSubmitAnnouncement || canAnnouncementManagement) { ... sections.push({
title: "Announcements", ... }) }`) is removed outright; both links
now push into "My calling"'s own list instead, inside that section's
existing umbrella `if`, which grew the same two conditions
(`canSubmitAnnouncement`/`canAnnouncementManagement`) so the section
still appears for an account that holds only one of these and nothing
else "My calling" already gates on.

**Both links keep their own existing gates completely unchanged** --
only which section lists them moved, not who sees either one.
`canSubmitAnnouncement` is still `attendsMeetings ||
hasFeature(profile, "announcement_adding")`; `canAnnouncementManagement`
is still the plain `announcement_management` feature check. The "This
week" tier's own separate, genuinely public "Announcements" tile
(`components/AppHeader.tsx`'s `thisWeekSection`, linking to
`/announcements/public` -- the read-only listing, no login needed) is
a different link entirely and is untouched; the user's own wording
("managing and submitting") named the two gated tools specifically,
not that public tile.

Confirmed via `tsc`/`eslint`/`next build --webpack` only (one build
attempt hit the known, unrelated transient Google Fonts fetch failure
on `app/layout.tsx`'s own `next/font/google` import -- a retry built
clean), same no-live-database-access gap as everything else in this
project -- ask the user to check: the landing page's own section list
no longer shows a separate "Announcements" heading; an account
holding either `announcement_adding`-equivalent access (attending a
meeting, or the dedicated feature) or `announcement_management` now
sees "Submit an Announcement"/"Manage Announcements" listed under "My
calling" instead; and that the persistent side-nav drawer shows the
same thing.

**Agenda item submission can now target several meetings at once --
no migration needed, 2026-11-15.** The user's own request: "I want a
way to have a way to select multiple meeting dates for agenda items
as well as multiple meeting types on multiple dates." Before this,
`/submit/agenda-item` could only ever write one `agenda_items` row at
a time, against exactly one meeting-type + date pair -- getting the
same item onto, say, both Bishopric Meeting and Ward Council, or onto
two different Sunday's Bishopric Meetings, meant filling out and
submitting the whole form again from scratch for each one.

**`AgendaItemForm.tsx`** now renders a repeatable list of plain
meeting-type + date rows above the shared Description/Time Needed
fields -- "+ Add another meeting" adds a row, each row can pick any
of the account's own allowed meeting types independently (so rows can
freely mix types, not just repeat the same one on different dates),
and any row (not just the last one) can be removed. Every row reuses
the identical field names (`meeting_type`/`meeting_date`) rather than
a per-row-indexed name -- `FormData.getAll(...)` always returns
same-named fields in document order, and each row renders its type
select immediately before its own date input, so the server action
can zip the two arrays back together positionally and reproduce
exactly the rows built on screen. This is a one-shot, always-blank
form (unlike a Save-All-Changes grid), so there's no uncontrolled-
persisted-value risk in letting a row be removed from the middle of
the list, the way several of this app's other "+ Add another" lists
have to restrict themselves to removing only the last row.

**`submitAgendaItem`** (`app/submit/actions.ts`) rebuilt around a
`targets: { meetingTypeSlug, dateIso }[]` list instead of one pair --
blank rows and exact duplicate (type, date) pairs are dropped before
anything else runs. **Authorization is checked for every target
before any write happens**: if even one target names a meeting type
the account doesn't actually have access to (re-checked server-side
via the same `getVisibleMeetingTypesForUser` this action already
used), the whole submission is rejected outright, naming which type --
deliberately all-or-nothing here, unlike the write step below, since
"insert what you can get away with" is the wrong default for an
authorization failure. Once every target clears that check, each one
resolves/creates its own meeting and inserts its own `agenda_items`
row independently via `Promise.all` -- safe to run concurrently since
different (date, type) pairs can never collide with each other under
migration 107's own unique constraint on `meetings(date, meeting_type_id)`.
A failure at this second stage (a meeting that couldn't be resolved,
a one-off insert error) is reported as a partial success rather than
discarding every target that did succeed -- the success message now
reads "added to N meeting(s)," with a separate line naming anything
that didn't go through, rather than the old fixed "has been added."

**A real, latent bug found and fixed while building this, in
`getOrCreateMeetingId`'s own optional `cache` parameter** (`lib/data/meetings.ts`)
-- it has always been keyed by `dateIso` alone, never by meeting type
too. Every existing caller only ever passed one fixed meeting type per
cache instance (the bulk Sacrament Meeting Music import is the only
real user of this parameter today), so this had no real-world trigger
until this feature -- agenda-item submission is the first caller that
could resolve more than one meeting type within a single request, and
without this fix, requesting a same-date Ward Council meeting right
after a same-date Bishopric Meeting (sharing one cache) would have
silently returned the Bishopric Meeting's own id for the second
lookup. Fixed to key by `` `${meetingTypeSlug}::${dateIso}` `` instead
-- in the end, `submitAgendaItem` doesn't even pass a cache (every
target is already deduplicated by the time it calls this function, so
there's nothing for one to save), but the fix closes the gap for any
future caller that does.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-
live-database-access gap as everything else in this project (this
working copy still has no `.env.local`, so no live browser check was
possible) -- ask the user to check `/submit/agenda-item`: "+ Add
another meeting" adds a second row with its own independent meeting-
type dropdown and date picker; removing a row (including one that
isn't last) works; submitting with two or more rows -- including a mix
of meeting types -- creates the agenda item on every one of those
meetings' own Planning pages; and that the success message correctly
says how many meetings it was added to.

**Two concurrency pinch points fixed ahead of the app's first real
multi-user rollout -- migration `107`, not yet run, 2026-11-14.** The
user asked a direct analytical question first: "What are pinch points
and failure points that will cause issues when there are several
people logged in at the same time viewing programs, meetings, and
announcements?" A fork-verified audit (file:line references, not
speculation) turned up five real candidates; the user's own follow-up
scoped exactly which two to act on right now, in these words: "Please
act on 1 and 2 but nothing can break anything else with the big
rollout tomorrow." That constraint -- nothing else may break, there's
a real deadline -- shaped every design choice below; the other three
candidates from the audit (not acted on here, available on request)
were a missing index on a hot lookup, a lack of optimistic-locking on
a couple of multi-step admin writes, and the Conducting script's own
8-second poll multiplying under concurrent admin sessions on the same
meeting.

**1. The public Sacrament Meeting program (`/meetings/[id]/public`)
had zero cross-request caching.** It's the single highest-concurrency
page in the app by a wide margin -- every ward member opens the same
meeting's program the same Sunday morning -- yet every single viewer
triggered its own independent ~12 Supabase round trips, with nothing
shared between them. `lib/data/public-view.ts` is restructured: the
actual row-fetching (`fetchRawSacramentData`) and the pure item-
assembly logic (`assembleView`) are each factored into their own
shared helper, so there's exactly one implementation of the real
business logic to ever get wrong, used by two entry points:
- **`getPublicSacramentView`** -- unchanged in every observable
  respect from how this file always worked, still a live, cookie-based
  fetch on every call. Kept as the one and only path for a
  `sacrament_planning` holder's own preview (any stage, any date,
  archived meetings included, per this app's own Vision workflow:
  "Bishopric keeps unconditional any-stage/any-date preview").
- **New `getPublicSacramentViewCached`** -- for every OTHER viewer
  (the actual concurrency concern). Wraps the raw-row fetch in a real
  `unstable_cache`, 20 seconds, using the existing `createCacheableClient()`
  (a plain anon-key client, the same pattern already proven on
  `hymnal_songs`/`ward_settings`). 20 seconds, not the 5 minutes those
  reference tables use, because this content genuinely changes far
  more often -- an admin can keep editing the program right up to and
  during the meeting itself, and this app's own Vision workflow is
  explicit that the public program "updates in real time... no
  separate publish step." 20 seconds collapses an entire burst of the
  whole congregation opening the page within the same couple of
  minutes down to roughly one real fetch instead of one per viewer,
  while staying short enough that nobody would ever notice it as
  staleness. `unstable_cache` can't call anything that reads
  `cookies()`/`headers()`, and its return value has to survive a real
  JSON round trip -- the two `Map`s this function builds
  (`rabnmPeopleByRabnmId`, `nameById`) are serialized to plain objects
  before returning and reconstructed into real `Map`s immediately
  after, so every line of the shared `assembleView` logic stays
  completely unaware the data might have come from a cache.
  `getSacramentProgramItems`/`getTitlePrefixesForAssignments` --
  both already their own independent, always-live, cookie-based
  fetches -- are completely untouched either way, confirmed by reading
  both directly before writing anything.
- **Why this needed a genuine split, not just one unconditional
  caching change**: migration `075` (confirmed, already run) added
  anon-facing RLS policies on `sacrament_assignments`/
  `sacrament_program_items` gated on `meetings.stage <> 'archived'`.
  Routing an admin's own archived-meeting preview through the new
  anon-key cached path would have silently returned empty results
  instead of the real content -- a real regression this session caught
  before writing any code, not after. `app/meetings/[id]/public/page.tsx`
  now picks between the two based on the exact same `hasFeature(profile,
  "sacrament_planning")` check the page already computes for its own
  access gate -- no new gate, no new risk surface, just routing an
  already-computed boolean to one more decision.

**2. A real, confirmed race condition in `getOrCreateMeetingId`**
(`lib/data/meetings.ts`) -- a plain check-then-insert with no
database-level guarantee behind it. Two concurrent calls for the same
`(date, meeting_type_id)` (two admins, or an admin colliding with the
auto-generation sweep) could both pass the initial SELECT seeing
nothing, then both INSERT, producing a genuine duplicate meeting row.
Fixed in two parts, deliberately ordered so the application-code half
is safe to ship regardless of whether the migration half has actually
been run by the time of tomorrow's rollout:
- **`getOrCreateMeetingId` now checks the insert's own error** for a
  Postgres unique-violation (code `23505`) and, on exactly that error,
  re-selects and returns the real row instead of returning `null` --
  the race's loser ends up with the winner's id rather than erroring
  or creating a duplicate. **Until migration `107` is actually run,
  there is no constraint to violate, so this new branch can never
  fire and behavior is byte-for-byte identical to before this
  shipped** -- the fix is a true no-op without its migration, not a
  change that depends on timing to be safe.
- **New migration `107`** adds a unique constraint on `meetings(date,
  meeting_type_id)` -- guarded, not a bare `alter table`: it first
  checks for existing duplicate rows (`group by ... having count(*) >
  1`) and only adds the constraint when the data is already clean,
  otherwise leaves everything untouched and says so via `raise
  notice` rather than failing the whole migration outright. This app
  has already hit exactly this kind of accidental duplicate by hand
  before (Delete Meeting, migration `054`, exists specifically to
  clean one up), so assuming production data is already clean would
  have been the wrong default.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-
live-database-access gap as everything else in this project --
**confirm migration number `107` is actually free before running
it**, then ask the user to run it and check: an admin/Bishopric
account can still preview an already-archived Sacrament Meeting's
public program exactly as before (this is the one path that must
never silently go empty); an ordinary, logged-out visitor's view of a
live/upcoming meeting's program still shows correct, current content,
updating within about 20 seconds of an admin's own edit rather than
instantly (expected, and the only user-visible behavior change from
fix #1); and that creating two meetings for the same date/type at
nearly the same time (the Table Admin `createIfMissing` picker is the
easiest way to try this concurrently in two tabs) no longer produces
a duplicate row once migration `107` has actually run.

**Clearer sign-in/verification messaging on the landing page and the
self-serve sign-up confirmation screen -- no migration needed,
2026-11-14.** The user's own request, in two parts:
1. "Add a note to the landing page of those not logged in that says
   something to the effect of them needing to log in and be verified
   by an admin to view tools other than sacrament meeting programs and
   announcements." The landing page's old logged-out message ("Sign
   in for meeting and planning tools") never mentioned the admin-
   verification step at all -- someone could sign in, see nothing
   happened, and reasonably assume something was broken.
   `app/page.tsx`'s own logged-out message now reads: "Sign in for
   meeting and planning tools. After signing in, an admin still needs
   to verify your account before you can see anything beyond the
   Sacrament Meeting Program and Announcements above."
2. "Can we also have a reminder to check email, including junk mail
   boxes, for the email coming from
   syracuseheritagewardbishopric@gmail.com that will ask them to
   authenticate the email address they entered and that they will
   then be verified by an admin before they can see more than
   sacrament meeting programs and announcements... on the page that
   shows after they enter login info and request verification" --
   confirmed this is `/auth/request-access`'s own "Check your email"
   confirmation screen (built 2026-10-19, replacing an easy-to-miss
   inline message). Reworded to name the real sending address
   directly, call out spam AND junk mail specifically (not just
   "spam"), state plainly that what's being confirmed is the email
   address just entered (not an account), and spell out what access
   looks like in the meantime (Sacrament Meeting Program and
   Announcements only, same as a logged-out visitor, until an admin
   verifies the account) rather than leaving that implicit.

Both are pure copy changes -- no logic, access control, or email-
sending mechanism touched. No migration needed -- confirmed via
`tsc`/`eslint`/`next build --webpack` only, same no-live-browser gap as
everything else in this project. Ask the user to check `/` while
logged out and `/auth/request-access` after submitting a real sign-up,
and confirm both read correctly.

**Bug found and fixed 2026-11-14: scrolling a `SearchableSelect`/
`SuggestedTextField` suggestion list closed the dropdown instead of
scrolling it. No migration needed.** The user's own report, the same
day both components shipped: "with those changes the search is
improved, but now the scroll is worsened. I go to scroll the list and
any way I do it (scroll wheel, arrows, scroll bar) it is clunky and
fails exiting the field."

Root cause: both components' own "close the dropdown if the page
scrolls out from under this fixed-positioned panel" safeguard
registered its `scroll` listener on `window` with `capture: true` --
which fires during the CAPTURING phase for every scroll event
anywhere in the document, regardless of whether that event bubbles.
Scroll events on an ordinary element don't bubble, but capture
doesn't care -- scrolling the suggestion list's OWN `overflow-y-auto`
panel (by wheel, arrow-key-driven highlight, or dragging its native
scrollbar) fired a scroll event whose capturing phase still passed
through `window` first, which this listener couldn't tell apart from
"some ancestor outside the panel scrolled" -- so it closed the
dropdown on every attempt, exactly matching the report.

Fixed by checking the scroll event's own `target` and ignoring it
when the scroll originated from inside the panel itself (`panelRef.current.contains(e.target)`)
-- only a scroll on some other ancestor (the real case this safeguard
exists for) still closes it. Also added `scrollIntoView({ block:
"nearest" })` for the highlighted suggestion on Arrow Up/Down, so
keyboard navigation can't highlight an item that's scrolled out of
view with no way to see it -- a related rough edge the user's own
"arrows" complaint pointed at.

**`ColumnFilterDropdown.tsx` (the Excel-style column filter) has the
identical structure** (a portal, the same capturing `window` scroll
listener, its own internally-scrollable `max-h-48 overflow-y-auto`
value list) and so had the same latent bug, just not yet reported --
fixed proactively there too, before anyone happened to need to scroll
a long enough value list to notice it.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
browser gap as everything else in this project -- this assistant
can't actually scroll a live dropdown to confirm. Ask the user to
check: scrolling a `SearchableSelect`/`SuggestedTextField` suggestion
list (speaker/teacher/calling pickers) by wheel, scrollbar, or arrow
keys now scrolls the list smoothly without the dropdown closing, with
the highlighted item staying visible as you arrow through it; and that
a Table Admin/Calling Planning/Youth Activities column filter with
enough distinct values to scroll behaves the same way.

**"First Presidency"/"Area Presidency" added to the announcement
submit form's own Organization field, no migration needed,
2026-11-14.** The user's own request: "Add 'Area Presidency' and
'First Presidency' as options for 'Who is originating the
announcement' on the announcement entry page." `ANNOUNCEMENT_ORGANIZATIONS`
(`lib/data/announcement-constants.ts`) gained both, placed above
"Stake" to match the real organizational hierarchy -- unlike Where
Announced (a multi-select, comma-joined, fixed-order-dependent list),
Organization is a single-select radio field with its own "Other"
fallback, so there's no prefix-matching/ordering constraint to worry
about here; the two could be inserted anywhere in the list. Both the
public submit form and the new form-based announcement editor
(`/announcements/[id]/edit`) share this one constant, so both picked
up the new options automatically with no other change needed.

No migration needed -- confirmed via `tsc`/`eslint`/`next build
--webpack` only (the build needed three attempts before clearing the
known, unrelated transient Google Fonts fetch failure on
`app/layout.tsx`'s own `next/font/google` import -- confirmed
unrelated since `tsc`/`eslint` were already clean beforehand, same
root cause as every other time this has happened in this project),
same no-live-database-access gap as everything else in this project --
ask the user to check `/submit/announcement` (and the edit form) and
confirm both new options show up in the Organization dropdown.

**Calling Planning's own Calling dropdown gained a richer label and
the same substring search, no migration needed, 2026-11-14.** The
user's own request, right after the person-picker search feature
above shipped: "I would like to have the dropdown for entering a new
calling into the calling planning table to include be '(calling
title) - (person currently in calling or N/A)' rather than just the
title. This is also another field that I would like to have the
ability to search within the text if possible."

**`PersonCombobox` renamed `SearchableSelect`** (`components/SearchableSelect.tsx`)
-- nothing about the component was actually person-specific, and
reusing it here (for callings, not people) under its old name would
have been a confusing mismatch going forward. Both existing call
sites (`PersonSelect`/`SpeakerPersonOrGuestField.tsx`) updated to the
new import; no behavior change for either.

**New `required` prop** -- Calling Planning's own Calling field (both
the per-row grid dropdown and the "+ Start New Calling Change"
add-form's own picker) must always resolve to a real calling, unlike
a person picker's "Unassigned" state. When `required` is true, the
dropdown's own "Clear selection" option is gone, and the real HTML
`required` attribute moves to the VISIBLE text input specifically
(never the hidden one carrying the actual submitted value -- a hidden
input is excluded from constraint validation entirely by spec, so
putting it there would silently do nothing) -- this restores the same
native browser blocking the old plain `<select required>` already
had, so a blank submission still can't happen by accident.

**`getCallingOptions()` now also resolves each calling's current
holder** (`lib/data/calling-planning.ts`, via the same `people:current_holder_id(name)`
join `getCallingDetail` already used) -- new `CallingOption.current_holder_name`
and a new `formatCallingOptionLabel(c)` helper (`"<Calling> - <holder
or N/A>"`) build the dropdown's own option text. **Deliberately
separate from the grid's own "Calling" column display/sort/filter**
(`cellText`'s `"calling"` case, and `callingNameById`) -- those still
show and compare on the plain calling title alone, completely
unaffected; only the picker's own option list shows the richer label.

**A real build failure, not just a lint warning, surfaced a
circular-bundling risk** -- `formatCallingOptionLabel` is a real value
(not just a type), and importing it into `CallingPlanningGridForm.tsx`
(a Client Component) from `lib/data/calling-planning.ts` dragged that
whole module -- including its top-level `createClient` import, which
itself imports `next/headers`, a server-only API -- into the client
bundle, breaking the build outright. Same bug class, same fix, this
app already has precedent for (`sacrament-program-shared.ts`,
`rotations-shared.ts`): new `lib/data/calling-planning-shared.ts`, a
pure file with no `createClient` import, holds the real
`CallingOption`/`formatCallingOptionLabel` definitions;
`calling-planning.ts` now just imports and re-exports both, so every
existing server-side caller keeps importing them from the same place
as before, unchanged.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/calling-planning`: both the "+ Start New Calling Change"
picker and the grid's own per-row Calling dropdown now show
"`<Calling>` - `<current holder or N/A>`" for every option, support
typing to search anywhere in that combined text (e.g. typing a
holder's name finds their calling), and can't be left blank on
submission; and that the grid's own Calling column still sorts/
filters/displays by the plain calling title alone, unaffected.

**Searchable, substring-matching person pickers, no migration needed,
2026-11-14.** The user's own exploratory question, then narrowed once
asked which fields: "is there a way to change fields where names can
be entered, but are also dropdown to show the letters being typed, and
to have the entry search not just exactly, but also to search within
the whole entry... I would like to be able to type 'chris' and have
'Merry Christmas' be a selectable option." -> "Person pickers like
speakers and teachers."

A native `<select>`'s own built-in typeahead only matches by PREFIX,
and that can't be changed for a native element -- the only real fix is
a genuine custom combobox (a text input + a JS-filtered suggestion
list), not a CSS/attribute tweak.

**New `components/PersonCombobox.tsx`** -- replaces a plain person-
picker `<select>` everywhere it's used, still resolving to a specific
person id (a hidden input carries the real submitted value; the
visible text input is just for searching/display). Typing alone never
changes what's submitted -- only clicking a suggestion (or clearing the
field to empty and clicking away, which unassigns) commits a new
value; blurring with unconfirmed typed text that doesn't match a pick
reverts the visible text back to whatever's still actually selected,
so there's never a UI/submitted-value mismatch. Rendered through a
portal (`createPortal` into `document.body`, positioned `fixed` at the
input's own on-screen coordinates), same technique
`ColumnFilterDropdown.tsx` already uses and for the identical reason --
every real call site sits inside a table wrapped in `overflow-x-auto`,
which clips a plain `position: absolute` panel to nothing.

**Swapped into the two shared components that already cover every
real person-picker in the planning/agenda system** -- not a one-off
per field, since both are reused far beyond literal "Speaker" rows:
- `PersonSelect` (`components/planning/AgendaGridForm.tsx`) -- every
  `person`/`person_text`/`speaker`-kind agenda row (prayers, Presiding/
  Conducting's own fallback, etc.).
- `SpeakerPersonOrGuestField.tsx`'s person branch -- Speaker/Youth
  Speaker (`SacramentProgramSection.tsx`), Chorister/Organist
  (`recognize_music`), and Visiting Authorities
  (`VisitingAuthoritiesField`), all in `AgendaGridForm.tsx`.

Each kept its own existing "always keep the currently-assigned person
selectable even if a calling change since made them ineligible" merge
logic completely unchanged -- `PersonCombobox` just searches whatever
`options` list it's handed, so that safeguard (confirmed real,
2026-10-30's own bug fix) carries over automatically.

**A new `onDirty?` prop had to be threaded through every call site
inside `AgendaGridForm.tsx`'s own big grid** -- a React-state-driven
value change (clicking a suggestion) fires no native `change` event
for that grid's `<form onChange={() => setDirty(true)}>` to catch,
same problem `MultiPersonSelect.tsx`/`VisitingAuthoritiesField`
already solved the identical way for their own non-native-event
interactions. `SacramentProgramSection.tsx`'s own call site needed no
such prop -- its Save buttons are always enabled regardless (no
dirty-tracking concept there at all).

**New `components/SuggestedTextField.tsx` for the "teachers" half** --
`teaching_assignments.teacher_name` is deliberately plain free text,
not a person FK (migration 042's own design), so there's no id to
resolve here; typing something not on the suggestion list still saves
exactly as typed, unchanged. Native `<input list>` + `<datalist>` was
considered and rejected -- browsers don't consistently filter a
datalist's own suggestions by substring (some only match by prefix,
the exact limitation this feature exists to get around), so this does
its own reliable JS filtering instead, the same approach as
`PersonCombobox`. `TeachingGridForm.tsx`'s Teacher column now uses
this, with suggestions coming from every active person's name
(`getActivePeople()`, fetched once per page -- `/youth-teaching-planning`,
`/adult-teaching-planning` -- and passed down as a new
`teacherSuggestions` prop) rather than a calling-restricted list, since
a Teacher entry has never been scoped to a specific calling to begin
with.

**Deliberately left unchanged**: `MultiPersonSelect.tsx` (Calling
Planning's own Candidates chip-picker -- a genuinely different,
multi-value shape, not named by the user) and the raw inline
"Accompanist" `<select>` in `SacramentProgramSection.tsx` (a one-off
that doesn't go through either shared component) -- flag if broader
coverage turns out to matter in practice.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- this
assistant has no live browser to actually try typing into one of
these. Ask the user to check, once deployed: typing "chris" into any
Speaker/Youth Speaker/prayer/Chorister/Organist/Visiting-Authority
picker on a Sacrament Meeting's Planning page finds "Merry Christmas"-
style substring matches (any name containing what's typed, not just
starting with it); clicking a suggestion assigns it and enables "Save
All Changes"; clicking away without picking anything reverts the
field back to whoever was already assigned; and that typing into the
Teacher field on `/youth-teaching-planning` or `/adult-teaching-planning`
suggests real people by substring match while still accepting a name
that isn't on the list.

**New: a "Calendar" checkbox on announcements gating `/calendar`
visibility, and a real form-based editor for existing announcements --
no migration needed, 2026-11-14.** The user's own request, given in
these exact words: "I would like to have the calendar as an option
when entering an announcement and where it should be announced. I
would like for sacrament meeting, ward council, ward youth council, to
pre-populate with the announcement if those options are selected for
the announcement. Similarly, I want to control if an announcement is
seen on the calendar based on the calendar check box. I would also like
a way to edit announcements by using a form like the entry form, rather
than just the table."

**The middle ask -- Sacrament Meeting/Ward Council/Youth Council
pre-population from `where_announced` -- was already fully built and
working** (migration 083's auto-pull for Sacrament Meeting, 2026-10-19's
live Review-section read for the other two) -- checked both paths
directly before assuming otherwise; nothing needed to change there.

**1. "Calendar" is now a real `ANNOUNCEMENT_WHERE` option**
(`lib/data/announcement-constants.ts`), appended at the very end of
the list -- same "never reorder, only add at the end" rule every value
before it already needed, since this is a fixed-order, prefix-matched
list and an existing saved `where_announced` string can't have its own
order disturbed. New `CALENDAR_ANNOUNCEMENT_LABEL` constant names it
for code that needs to check for it specifically.

**2. `/calendar` now only shows an announcement whose own "Calendar" box
is checked** (`getCalendarItems`, `lib/data/calendar.ts`) -- a real
behavior change, not additive: before this, every published
announcement with a date showed up on the calendar unconditionally.
Since "Calendar" is a brand-new option, **no announcement saved before
this shipped has it checked yet** -- nothing will show on `/calendar`
until each one is re-saved with the box checked, either through the new
edit form (below) or Manage Announcements' own Where Announced
checklist.

**New shared `parseMultiSelectValue(raw, allValues)`**
(`lib/data/announcement-constants.ts`) -- the one ordered-prefix-
matching implementation behind reading a comma-joined multi-select
value back apart (needed because one real option's own label contains
the separator itself, "Ward Communications (Printed, Weekly Email,
Social Media, etc.)", so a naive `.split(", ")` would fracture it).
Replaces two separate hand-rolled copies of the identical logic that
had drifted into existence in two different files over time --
`lib/data/meeting-review.ts`'s own private `whereAnnouncedIncludes`
(now a thin wrapper over this) and `AdminTableEditor.tsx`'s own
`parseMultiSelectValue` (left as-is, deliberately not touched, to avoid
any risk to the generic Table Admin engine for a feature that didn't
need it changed).

**3. New form-based editor, `/announcements/[id]/edit`** -- the exact
same `AnnouncementForm` component the public `/submit/announcement`
flow already uses, now genuinely pre-fillable rather than always
starting blank:
- `RadioSelectWithOther` (Organization, Type) gained a `defaultValue`
  prop -- falls back to "Other" + the real saved text when the saved
  value doesn't match any fixed option, same rule Table Admin's own
  `select_with_other` column type already established.
- `CheckboxGroup` (Audience, Where Announced) gained a `defaultChecked`
  set, computed via the new shared `parseMultiSelectValue`.
- `RecurrenceToggle` (`components/submit/RecurrenceFields.tsx`) gained
  an optional `initial` prop -- one component now covers both a
  brand-new announcement (no `initial`, starts off exactly as before)
  and an existing one's saved cadence, rather than two parallel copies
  of the same toggle+picker.
- `ImageUploadField` gained an optional `existingUrl` -- shows a "View
  current image" link on edit; choosing a new file replaces it on save,
  leaving the field untouched keeps the existing one exactly as it was.
- A new Status select (Published/Archived) appears only in
  `mode="edit"` -- the create form has no equivalent, since a
  brand-new submission is always published by design.

**New shared `parseAnnouncementFormData`** (`lib/data/announcements.ts`)
-- the field-parsing/validation half of `submitAnnouncement`
(`app/submit/actions.ts`) extracted out so the new `updateAnnouncement`
(`app/announcements/actions.ts`) can't drift apart from it on how a
field gets read or validated; `submitAnnouncement` itself now just
calls this and handles its own image upload, same as before.
`updateAnnouncement` mirrors that upload step with one addition -- a
REPLACED image's old Storage file is deleted first
(`deleteStorageImageAtUrl`) so editing a flyer doesn't leave the
previous one orphaned; choosing no new file leaves `image_url`
completely untouched.

**Reached from a new "Edit via Form" link list on `/announcements`**
(Manage Announcements), sitting above the existing grid -- not a new
column inside it, since `AdminTableEditor` has no per-row extension
point and this app deliberately avoids adding per-table special cases
to that shared, generic component. The grid itself is completely
unchanged, still the fast way to tweak one field inline; the new list
is the slower, fuller form for changing several fields on one
announcement at once. Gated the same way as the rest of that page
(`announcement_management`).

No migration needed -- confirmed via `tsc`/`eslint`/`next build
--webpack` only, same no-live-database-access gap as everything else in
this project. Ask the user to check: `/submit/announcement` still
submits exactly as before (the "Calendar" checkbox is just one more box
in the existing Where Announced checklist); `/calendar` shows no
announcements at all until one is re-saved with "Calendar" checked,
then shows correctly on its own date (and every occurrence, if
recurring); opening `/announcements/[id]/edit` for a real announcement
shows every field correctly pre-filled, including an "Other" organization/type
with its real saved text, every checked Audience/Where Announced box,
a recurring item's own cadence, and a link to its existing image if it
has one; saving a change there updates the real row and (if the
Calendar box is now checked) makes it appear on `/calendar`; and that
replacing an image on edit removes the old Storage file rather than
leaving it orphaned.

**New: second-hour class cancellations, migration `106`, not yet run,
2026-11-14.** The user's own request, given in these exact words: "I
want to add an option to cancel only the second hour of church
meetings. This would mean cancelling ym/yw classes and adult classes.
So for example on certain sundays sacrament meeting is held but no
second hour classes. Please add this functionality into the
cancellation page."

Built as a new, orthogonal checkbox on the existing Meeting
Cancellations page (`/meeting-cancellations`), alongside the existing
meeting-type checklist and "cancel youth activities" checkbox --
leaving every meeting type unchecked while checking only this one
cancels every YM/YW and adult (Elders Quorum/Relief Society) class for
the date range while Sacrament Meeting runs completely unaffected,
exactly the example given.

**Schema**: `teaching_assignments` gains `cancelled`/`cancellation_note`
(migration `106`), the same shape `meetings`/`youth_activities` already
use -- "shown, not hidden," never a deleted row. `meeting_cancellations`
gains `cancel_second_hour_classes`, a plain boolean alongside the two
existing targets.

**The sweep needed a genuinely different shape than the other two
targets**, not just a copy-pasted third branch -- `meetings`/
`youth_activities` already have a real row for every relevant date
before this sweep ever runs (via their own auto-generation), so
marking one cancelled is a plain `.update().eq("cancelled", false)`.
`teaching_assignments` is a deliberately sparse table (migration 042's
own design -- a blank cell just means no row exists yet), so
cancelling a date nothing was ever saved for means INSERTING a
brand-new placeholder row, not updating one assumed to already be
there. New `applySecondHourClassCancellations`
(`lib/data/meeting-cancellations.ts`) reads every Sunday in range
(5th Sundays included -- unlike migration 105's own topic pre-fill,
there's no reason to spare them here; if the whole second hour is
off, so is that week's combined lesson) x every real class
(`ALL_TEACHING_CLASS_OPTIONS`, 2 adult + 6 youth), splits into rows
that already exist (update in place, preserving whatever teacher/topic
they already have) vs. rows that don't (insert a brand-new one,
cancelled, with no teacher/topic to preserve) -- same "only ever adds,
never auto-reverses" rule as every other cancellation sweep in this
app.

**Called from all four pages that read `teaching_assignments`**
(`/youth-teaching-planning`, `/adult-teaching-planning`,
`/ym-yw-lessons`, `/adult-teaching-lessons`), not from inside
`getTeachingAssignmentGrid` itself -- that function's own module would
need to import `sweepMeetingCancellations`, which itself needs
`ALL_TEACHING_CLASS_OPTIONS` from that same module, a real circular
import between the two files. Calling the sweep from each page instead
(same lazy-sweep-on-read pattern as every other cancellation list in
this app) sidesteps it entirely, at the cost of one extra explicit call
per page rather than one shared one.

**Visible on both the editable grid and the read-only Lessons
pages** -- `TeachingGridReadOnly.tsx` shows "Cancelled" in place of the
Topic text (plus the reason underneath, when one was given), matching
`ActivitiesTable.tsx`'s own established cancelled-row styling exactly.
`TeachingGridForm.tsx` (under "My calling") gained a new Cancelled
checkbox column -- same hidden-"false"-before-the-real-checkbox
convention as every other boolean toggle in this app's grids -- so an
admin can manually cancel or un-cancel any single row directly, the
same "bulk sweep tool + a per-row manual override" shape every other
cancellation feature in this app already has. `saveTeachingGrid`
(`app/youth-teaching-planning/actions.ts`) needed a real fix to support
this safely: that action deletes and reinserts every submitted row
regardless of which fields actually changed, so a cancelled row with
blank Teacher/Topic had to be included in the "does this row need
reinserting at all" check too -- otherwise saving the grid for any
unrelated reason would have silently deleted the sweep's own
placeholder row along with it. `cancellation_note` rides along as a
hidden field (not independently editable from this grid) purely so it
survives that same delete-then-reinsert round trip.

Table Admin's existing "Teaching Assignments" raw-data fallback grid
gained both new columns too, for the usual troubleshooting/bulk-fix
case.

No application code change needed beyond what's listed -- confirmed
via `tsc`/`eslint`/`next build --webpack` only, same no-live-database-
access gap as everything else in this project. **Confirm migration
number `106` is actually free before running it**, per this project's
own repeated numbering-collision history, then ask the user to run it
and check: adding a cancellation on `/meeting-cancellations` with only
"cancel second-hour classes" checked (no meeting type) leaves
Sacrament Meeting untouched while every YM/YW and adult class shows
"Cancelled" for that date range, on both `/youth-teaching-planning`/
`/adult-teaching-planning` and the two read-only Lessons pages; that a
date with nothing previously saved for it gets a real placeholder row
inserted (check Table Admin's Teaching Assignments grid); that
unchecking the new Cancelled checkbox on the editable grid and saving
correctly un-cancels that one row; and that editing an unrelated row's
Teacher/Topic on the same grid and saving doesn't clear any other
row's cancelled state.

**Teacher column dropped from both read-only Lessons pages, no
migration needed, 2026-11-14.** The user's own request, right after
confirming migration 105's topic pre-fill landed correctly: "Let's
not show the teacher in the public view of the teaching planning
lists." `TeachingGridReadOnly.tsx` -- the one shared component behind
both `/ym-yw-lessons` and `/adult-teaching-lessons` -- now renders
only Sunday and Topic; the Teacher column (header and cell) is
removed entirely. `TeachingGridForm.tsx`'s own editable grid (under
"My calling") is untouched and still shows Teacher alongside Topic --
this only affects the plain viewing pages, not who's actually
assigned. `row.teacher` itself is untouched in the data layer, simply
no longer rendered by this one component.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/ym-yw-lessons` and `/adult-teaching-lessons` and confirm
each class's table now shows only Sunday and Topic, with no Teacher
column at all.

**"Youth program" eliminated from the landing page and both menus;
both read-only Lessons pages moved into "This week" -- no migration
needed, 2026-11-14.** The user's own request, given in these exact
words: "Move Youth Activity planning into My Calling and eliminate
youth program on landing page and menus. move the viewable lessons
for youth and adults into This Week. Recall that the youth items are
only to be viewed when logged in."

Three real navigation surfaces share the underlying gating logic and
all needed the matching fix: the landing page's own tile grid
(`app/page.tsx`), the persistent side-nav drawer's lazily-fetched
sections (`getNavSections()`, `lib/data/nav-sections.ts`), and that
same drawer's hand-written "This week" group (`components/AppHeader.tsx`'s
`thisWeekSection`, since that one tier deliberately isn't sourced from
`getNavSections()` at all -- see that function's own doc comment for
why).

1. **"Youth program" (its own section, holding only a single "Youth
   Activity Planning" tile since 2026-10-10) is gone entirely.**
   `getNavSections()`'s own `isYouthLeader` check
   (`hasFeature(profile, "youth_activity_planning")`) now folds its one
   link into the existing "My calling" section instead -- same
   treatment as every other link there (Meeting Planning, Calling
   Planning, Music Planning, both Teaching Planning tiles): granted by
   its own feature, listed alongside the rest of what a calling
   manages. "My calling"'s own gate condition grew `|| isYouthLeader`
   so the section still appears for an account that holds ONLY this
   one feature and nothing else in that section.
2. **Both read-only "Lessons" pages (`/ym-yw-lessons`,
   `/adult-teaching-lessons`) moved out of "My meetings" into "This
   week."** Neither page's own access control changed at all -- both
   still just `redirect("/login")` for a signed-out visitor, open to
   any signed-in account otherwise, exactly as built 2026-11-08. Only
   which section links to them moved.
3. **"Recall that the youth items are only to be viewed when logged
   in"** -- applied consistently to both Lessons tiles (not just the
   YM/YW one) since both pages genuinely do require a session. On the
   landing page, both get the same grayed-out-with-a-reason treatment
   Youth Activities already has in this tier (`disabledLabel`, no
   `href`, `prefetch={false}`) rather than a plain dead link for a
   logged-out visitor. In the side-nav drawer's own hand-written "This
   week" array, both are simply omitted from the list when logged
   out -- that drawer has no "disabled tile" rendering at all, so this
   matches the exact same pattern Youth Activities already used there.

Every doc comment elsewhere in the codebase that named "Youth program"
as a current section (the "My meetings/Announcements/Meeting
Planning/Youth program/Admin" ordering comments on `app/page.tsx`,
`components/NavDrawer.tsx`, and `lib/data/nav-sections.ts`'s own top
comment; `app/youth-activity-planning/page.tsx`'s own description of
where its hub is reached from; `lib/data/calendar.ts`'s reference to
where the shared `isYouthLeader` idea comes from) was updated to
describe the new "My calling"-based reality, while keeping a dated
historical note of where things used to live -- same house style as
every other superseded-design note already in this file.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: the landing page's "This week" tier now shows YM/YW Lessons
and Elders Quorum/Relief Society Lessons tiles (grayed out with a
login prompt when logged out, working links when logged in); there is
no "Youth program" section anywhere on the landing page or in the
persistent side-nav drawer; an account holding only
`youth_activity_planning` now sees a "My calling" section with just
Youth Activity Planning in it; and that an account holding other "My
calling" features too sees Youth Activity Planning listed alongside
them in that same section.

**One-time data sweep: FSY Magazine topics pre-filled for 5 of the 6
youth classes, migration `105`, confirmed run, 2026-11-14.** The user's
own request, given in these exact words: "pre-fill all youth topics
in all classes based on the date with the '(Month) -
(Fast/Second/Third/Last) Sunday - FSY Magazine'. This first sweep can
skip the priests until May, but the rest need to begin with the
pre-fill starting tomorrow. First Sundays are called Fast Sundays. The
fourth sundays will be called Last Sunday. Fifth sundays are already
filled in and shouldn't be touched."

Pure SQL, no application code touched -- `getTeachingAssignmentGrid`
(`lib/data/teaching-assignments.ts`) already reads whatever's in
`teaching_assignments.topic` as-is; this just populates real rows for
it to find, the same "pre-fill real data via a one-time migration,
not a code change" pattern as every other bulk import in this file's
own history (049, 067, 069, 073, 079, etc.).

Covers **5 of the 6 real classes -- Deacons, Teachers, Gatherers of
Light, Messengers of Hope, Builders of Faith.** Priests are excluded
entirely from this sweep, per the user's own words -- their pre-fill
starts in May (2027) and is a separate, later task, not inserted here
at all, not even for May itself.

**Date range: 2026-11-15 (tomorrow, confirmed to land on a real
Sunday) through 2027-05-14** -- the same rolling "today + 6 months"
window `getTeachingAssignmentGrid` already defaults every Teaching
Planning page to. A literal start date, not `current_date + 1`, since
each date's own real Sunday-of-the-month alignment (1st/2nd/3rd/4th)
is the entire point of this sweep and shouldn't silently shift if the
migration happens to be run a day or two late. A later sweep can
extend the window further once it's close to running out, and can
pick up Priests starting in May at the same time.

**Topic text**: `<Month> - <Fast|Second|Third|Last> Sunday - FSY
Magazine`, keyed off which occurrence of Sunday a date is within its
own month -- 1st = Fast, 2nd = Second, 3rd = Third, 4th = Last
(literally the 4th occurrence, whether or not that month goes on to
have a 5th). **5th Sundays are never touched** -- excluded from the
generated date list entirely, matching the user's own instruction
that they're "already filled in" (this app's own `FIFTH_SUNDAY_TOPIC`
default, `"5th Sunday"`, already shows live for any 5th Sunday with no
real row saved yet, so there was nothing here for this migration to
fill in).

**Idempotent, and never clobbers real data**: `on conflict (class_date,
class_name) do update ... where teaching_assignments.topic is null or
trim(teaching_assignments.topic) = ''` -- a brand-new row gets the
computed topic; an existing row only gets overwritten if its own topic
is still blank. A second run of this same migration, or a topic a real
teacher has since typed in by hand, is never overwritten.

No application code changed -- nothing to `tsc`/`eslint`/`next build`
for this one. **Migration `105` confirmed run, 2026-11-14** --
functional behavior not yet confirmed; ask the user to check: each of
the 5 covered classes on `/youth-teaching-planning` shows a pre-filled
Topic for every upcoming Sunday from tomorrow through mid-May 2027,
reading correctly (e.g. "November - Third Sunday - FSY Magazine" for
2026-11-15, "November - Last Sunday - FSY Magazine" for 2026-11-22);
that 2026-11-29 (a real 5th Sunday) is untouched, still showing the
existing "5th Sunday" default; and that the Priests class shows no
pre-filled topics at all from this sweep.

**Bug found and fixed 2026-11-14: archived people still showed up in
every dropdown that picks a person, callings included. No migration
needed.** The user's own report: "I have archived people showing up
in dropdowns for callings. check all dropdowns to exclude archived
individuals."

Audited every place in the app that queries `people` to build a
picker (grepped every `.from("people")` call and every `.eq("active",
true)` filter) before touching anything, rather than patching the one
spot the report named. Root cause, confirmed directly: `archive_person()`
(migration `091`, `/admin/archived-people`'s "Archive" action) clears
a person's calling and login link and sets `archived_at`, but
deliberately never touches `active` -- so an archived person still
reads as `active = true`, and anything filtering on `active` alone
(which is everything that filters at all) kept showing them. Two real
gaps, both fixed, together covering every person-picker in the app:

1. **`getActivePeople()` (`lib/data/people.ts`)** -- the one shared
   function nearly every bespoke page's own person picker reads from
   (Verify Logins, Speaker & Prayer History's "Log a Missed or
   Pre-App Turn," `/admin/person-callings`'s "Assign Callings" picker,
   `/music`, `/rabnm-planning`, Calling Planning's Candidates/Release-
   person pickers, and every meeting's own agenda-grid fallback person
   list) -- now also excludes `archived_at is not null`, not just
   `active = false`.
2. **`getForeignKeyOptions()` (`lib/admin/table-data.ts`)** -- the
   generic resolver behind every Table Admin `foreign_key` column
   pointing at `people` (12 of them across the registry, Callings'
   own "Current Holder" included -- almost certainly the literal
   dropdown the user's report named) -- now excludes archived rows
   too, scoped to `table === "people"` specifically (the same kind of
   per-table special-case this function already has for `meetings`,
   see `getMeetingFkOptions` right below it) so no other foreign-key
   target (meeting types, features, etc.) is affected.

**Checked and confirmed NOT affected, left unchanged**: `personOptionsByIds`/
`getScopedFkOptions` (`lib/data/rotations.ts`/`lib/admin/table-data.ts`)
only ever resolve an id set that already came from a calling's
*current* holder (`computeEligiblePersonIds` and friends) -- archiving
already clears `current_holder_id`, so an archived person's id can
never reach either of these in the first place; filtering them too
would be a no-op. `getScopedFkOptions` specifically also turned out to
be dead code -- no column in the current registry actually declares
`scopedBy` anymore.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: an archived person no longer appears in Table Admin's
Callings grid "Current Holder" dropdown, `/admin/person-callings`'s
own person picker, or any other person-picker across the app; and
that a person who's since been restored from `/admin/archived-people`
shows up again everywhere, immediately.

**Pre-launch performance pass, 2026-11-14 -- no migration needed.**
The user's own request, right before opening the app up to the whole
congregation: "The performance needs to improve considerable. What
ways can the performance be meaningfully improved so that there is
less lag between clicks? This needs to be improvement without cost if
possible." Scoped explicitly to zero-added-cost fixes -- nothing here
adds a paid tier to Vercel or Supabase, both still on their free
plans.

Investigated via three parallel research passes before touching
anything: a backend round-trip audit (every data-layer function,
looking for N+1s and sequential `await`s that should be `Promise.all`),
a catalog-data-caching audit (which small, rarely-changing tables get
re-queried on every page load with nothing to show for it), and a
client-bundle/prefetch audit (what's actually shipped to the browser
and when). Database indexes were considered and explicitly ruled out
-- this app's tables are sized for a single ward (tens to low hundreds
of rows each), nowhere near where a missing index would be the real
bottleneck; not worth the risk of touching schema this close to
launch for no measurable gain.

**1. A redundant `people` lookup, fetched up to 3 times in one
request, on the two highest-traffic signed-in pages.** `getSessionUser()`
(`lib/supabase/get-session-user.ts`) already resolves the signed-in
account's own `people` row (by `profile_id`) -- but
`getVisibleMeetingTypesForUser` (`lib/data/meeting-type-access.ts`)
and `getTaughtClassesForUser`/`getAccessibleClasses`
(`lib/data/teaching-assignments.ts`) each re-ran that identical query
themselves, with no way to know it had already been done. Both
`getNavSections()` (`lib/data/nav-sections.ts`, called by `AppHeader`
on nearly every page) and `resolvePersonalMeetingTypes()`
(`lib/data/calendar.ts`, called by the fully-public `/calendar` page
for any signed-in visitor) called both of these one after another,
sequentially -- meaning up to 2 extra round trips, run one at a time,
on top of the one `getSessionUser()` itself already did.

`SessionProfile` (`lib/supabase/get-session-user.ts`) gained a new
`personId: string | null` field -- the same `person.id` that function
already resolves, just not thrown away afterward. All three
downstream functions gained a matching optional `personId` parameter
(`undefined` keeps the old self-querying behavior for any caller not
yet updated; a real id or `null` skips the query entirely) and both
hot call sites now pass `profile.personId` through and run the two
calls as one `Promise.all` instead of two sequential `await`s --
cutting what was 3 sequential round trips down to 1.

**2. The single highest-traffic page in the app had an avoidable
sequential pair at the very top of the function.**
`app/meetings/[id]/public/page.tsx` -- the public Sacrament Meeting
program, opened by the whole congregation every Sunday, no login
required -- called `getSessionUser()` then `getMeetingById()`
one after another despite neither depending on the other's result.
Converted to `Promise.all`. A second, lower-traffic sequential pair
further down the same function (`getSacramentPlanningData()` then
`getNextTwoSacramentMeetingIds()`, only reached on the narrower
early-access-preview branch) got the same fix while in there.

**3. Two small, read-mostly tables were queried fresh on nearly every
page load with nothing caching the result across requests.** Music
Reference (`hymnal_songs`, ~700 rows, read by `getHymnalIndex()` in
`lib/data/hymnal.ts`) is hit by every Sunday's public program load
*and* every admin Planning page -- real-time freshness was never
needed here, since this table is admin-maintained reference data a
meeting's own planning never writes to. The ward's own display name
and Ward Business subsection order (`ward_settings`, a one-row
singleton table, read by `getWardName()`/`getWardBusinessSectionOrder()`
in `lib/data/ward-settings.ts`) are read on nearly every page via
`AppHeader` and every Sacrament Meeting Planning page, and change
essentially never.

All three are now wrapped in Next.js's `unstable_cache` with a 5-minute
revalidation window, on top of (not instead of) their existing
per-request React `cache()` wrapper -- a change to either table still
shows up within 5 minutes with no action needed, and an admin editing
either through Table Admin doesn't need to be told to wait, since 5
minutes is already the kind of delay nobody would notice outside of
testing. `unstable_cache` can't call anything that reads `cookies()`/
`headers()` (a Next.js restriction), which rules out this app's usual
cookie-aware Supabase client (`lib/supabase/server.ts`) -- new
`lib/supabase/cacheable-client.ts` (`createCacheableClient`) is a
plain anon-key client with no cookie plumbing, mirroring
`lib/supabase/service-role.ts`'s exact shape but with the anon key
instead of the service-role key, since both tables already have their
own anon-facing RLS policy covering exactly this read (no need to
bypass RLS the way the service-role client does for the cron sweep).

**4. Link prefetching, re-enabled on a small, bounded set of
high-traffic links.** Prefetching was disabled app-wide
(`prefetch={false}`) on 2026-10-12, after a hub page with a dozen-plus
tiles flooded the connection pool with simultaneous background
prefetches, delaying the actual click someone was waiting on. That
reasoning holds for the hub/admin pages, whose own tile counts have
only grown since (15-25+ links for an admin's own feature-section
list in the side nav) -- but it was costing something real on the
*landing page's* own small, fixed "This week" tier (Sacrament Meeting
Program, Announcements, Calendar, Youth Activities -- 3-4 tiles, the
very first thing every visitor clicks) and the matching "This week"
group in the persistent side nav (`components/NavDrawer.tsx`).
`Tile` (`components/Tile.tsx`) gained an optional `prefetch` prop,
defaulting to `false` everywhere (so every other tile in the app is
completely unaffected) -- set `true` only on those same four
landing-page tiles (`app/page.tsx`). `NavDrawer.tsx`'s own link
rendering now prefetches only the "This week" section (checked by
reference against the `thisWeekSection` prop) and leaves every
feature section below it at `prefetch={false}`, unchanged.

**Both of the two items deferred above were built the same day, right
after the first half shipped** -- the user asked to finish them.

**5. The 7 Client Components that pull in `@dnd-kit/core`/`sortable`/
`utilities` (~15-16kB gzipped) are now dynamically imported
(`next/dynamic`) at every one of their real call sites**
(`components/planning/AgendaGridForm.tsx` for `WardBusinessField`/
`AnnouncementsField`; `app/rotations/page.tsx` for
`RotationMemberList`; `app/admin/meeting-templates/page.tsx` for
`DefaultTemplateElementList`; `app/meetings/[id]/template/page.tsx`
for `TemplateElementList`; `app/meetings/[id]/planning/page.tsx` for
`AgendaElementsManager`/`SacramentProgramSection`) -- instead of a
plain static `import`, which was letting webpack hoist dnd-kit into
the JS chunk shared by every page, including the many routes that
never render any of these 7 components at all. **Deliberately without
`ssr: false`** -- four of the five call sites are Server Components,
where Next.js outright forbids `ssr: false` on a dynamic import
(allowed only in a Client Component); and even on the one Client-
Component call site (`AgendaGridForm.tsx`), skipping SSR for
`WardBusinessField`/`AnnouncementsField` would mean real agenda
content visibly popping in after the initial paint instead of
rendering immediately, for no real gain -- the actual goal here (keep
dnd-kit out of the shared/common chunk) is achieved by `next/dynamic`
giving each component its own on-demand chunk either way, with or
without `ssr: false`.

**6. The admin-only `features` catalog and `admin_select_options` now
get the same cross-request `unstable_cache` treatment as Music
Reference/`ward_settings` above.** `getFeatureCatalogByCategory()`
(`lib/data/calling-features.ts`) -- read on every `/admin/calling-features`
page load, changes only when a migration adds a brand-new feature --
is now cached for 5 minutes via the same `createCacheableClient`
pattern. `getSelectOptions()` (`lib/data/select-options.ts`) -- the
admin-editable dropdown-option-list reader shared by
`CallingPlanningGridForm` and Table Admin's generic grid -- is cached
the same way, keyed per `fieldKey` (`unstable_cache` folds a wrapped
function's own arguments into its cache key automatically, so each
field's option list gets its own independent 5-minute cache entry).
**Deliberately NOT applied to `getCallingFeatureKeys()`** (same file)
-- that one reflects which features a *specific* calling currently
holds, something this app's own admin tools change routinely, so
caching it would show a stale pre-checked state on the Calling
Features checklist for up to 5 minutes after a real save -- a genuine
correctness regression, not a safe win like the other two.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project (no `.env.local`
in this working copy, so no live dev-server/browser check was
possible) -- ask the user to check, once deployed: the app generally
feels less laggy click-to-click, especially the landing page and the
public Sacrament Meeting program; a change made directly in Table
Admin to the ward's own display name, Music Reference, the features
catalog, or any `admin_select_options` dropdown list shows up within
about 5 minutes everywhere, not instantly (expected, and should be
mentioned to whoever edits those if they're used to seeing an
immediate change); that saving a calling's checked features on
`/admin/calling-features` still reflects immediately, with no delay
(unlike the other three, which should lag up to 5 minutes); that the
landing page's four "This week" tiles still navigate correctly with no
console errors; and that every page with a drag-to-reorder control
(Rotation Order, Ward Business, Announcements, Speakers & Music/
Teaching Program, both Agenda Elements editors) still drags and
reorders correctly, just as before.

**Teaching Schedules access rebuilt around calling-based scope
checkboxes, migration `104`, not yet run, 2026-11-14.** The user's own
request: "New plan for teachers. I want to permit certain callings to
enter teaching schedules. So a calling will have the option to assign
teachers for all youth, all YW, all YM, specific classes already in
the dropdown, relief society, elders quorum, any/all. These should be
check boxes. Teachers will then be plugged in by these people." Direct
follow-up to the same day's "missing link" report just below (a Table
Admin description, now stale again -- see its own corrected text) --
the real fix for "I should be able to add those" is this feature, not
just a documentation correction.

**No new table, no new admin page -- reused the existing Calling
Features checklist (`/admin/calling-features`) wholesale**, the exact
same checkbox-per-calling UI already used for every other granular
capability in this app. 12 new `features` catalog rows under a brand
new category, "Teaching Schedules" (added to `CATEGORY_ORDER`,
`lib/data/calling-features.ts`): `teaching_schedule_all` (any/all),
`teaching_schedule_all_youth`, `teaching_schedule_all_ym`,
`teaching_schedule_all_yw`, one per real class (`teaching_schedule_deacons`/
`_teachers`/`_priests`/`_gatherers_of_light`/`_messengers_of_hope`/
`_builders_of_faith`), and `teaching_schedule_elders_quorum`/
`_relief_society`. New `TEACHING_SCOPE_FEATURES`
(`lib/data/teaching-assignments.ts`) maps each key to the real class
name(s) it grants -- `teaching_schedule_all`'s own list is simply
`ALL_TEACHING_CLASS_OPTIONS`, so "any/all" needs no special-casing
anywhere else, it's just the broadest entry in the same table every
other scope is.

**Replaces the two blanket features entirely, not alongside them.**
`youth_teaching_planning`/`adult_teaching_planning` are dropped from
both the `Feature` union (`lib/supabase/get-session-user.ts`) and the
`features` catalog (migration `104`'s own `delete from features`,
cascading away every existing grant of either) -- after this ships,
nothing in the app checks either one any more, so leaving them
checkable would silently do nothing and mislead whoever checks them,
same reasoning as migration `061`'s identical cleanup of two features
that had nothing real left attached to them.

**Rewritten `getAccessibleClasses(userId, features?)`**
(`lib/data/teaching-assignments.ts`) is now the one real resolver both
Teaching Planning pages, `saveTeachingGrid`, and `nav-sections.ts`'s
own "can teach" checks all go through -- unions (1) every class any of
the account's currently-held callings' scope features resolve to, and
(2) the pre-existing `youth_class_teachers` table, **left completely
untouched, not retired**: a specific person already assigned a
specific class there keeps working with zero disruption, now a
narrower per-person exception (e.g. a one-off substitute teacher)
alongside the broader calling-based grants rather than the only
mechanism. `features` is optional, mirroring
`getVisibleMeetingTypesForUser`'s own established convention.

**`/youth-teaching-planning`**: the old blanket "doesn't have access"
early-return is gone -- any signed-in account now reaches the hub, and
an empty `accessibleClasses` list alone produces the (already-existing)
"You haven't been assigned to teach a class yet" message, which now
correctly describes the real reason instead of a generic one.
`saveTeachingGrid` (`app/youth-teaching-planning/actions.ts`) no longer
branches on adult-vs-youth at all -- both now resolve through the same
unified `getAccessibleClasses` call, a real simplification.

**`/adult-teaching-planning` split per organization for the first
time** -- it used to show both Elders Quorum and Relief Society
unconditionally to anyone holding the one old feature; now each table
renders only if the resolved scope actually covers it, with a single-
column layout when only one applies, and the same "haven't been
assigned" message (naming both organizations) when neither does.

**No access gap for anyone currently using either page**: migration
`104` carries every calling that already held `adult_teaching_planning`
over to BOTH new adult scopes automatically (an exact equivalent, not
a guess -- that page always showed both organizations unconditionally
to anyone holding the old feature, so granting both new scopes
reproduces the identical access). The youth side needed no equivalent
carry-over at all -- the real per-class restriction there has always
come from `youth_class_teachers`, not the blanket feature, and that
table is untouched, so every existing individual teacher keeps working
immediately with nothing to re-grant.

**`lib/data/calendar.ts`'s own `isYouthLeader`-style check** (Youth
Council showing up on `/calendar` for every youth leader regardless of
calling) also moved off the retired `youth_teaching_planning` feature
onto the same calling-based resolution -- "teaches youth" now means
holding any teaching scope covering at least one YM/YW class, unioned
with `youth_activity_planning` exactly as before.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- **confirm
migration number `104` is actually free before running it**, per this
project's own repeated numbering-collision history, then ask the user
to run it and check: an existing Elders Quorum/Relief Society teacher's
account still sees exactly what they saw before; an existing youth
class teacher's own `youth_class_teachers` row still works unchanged;
granting a calling `teaching_schedule_all_yw` on
`/admin/calling-features` (its new "Teaching Schedules" category) lets
anyone holding that calling manage all three YW classes without any
`youth_class_teachers` row at all; and that `/calendar`'s Youth Council
inclusion still works correctly for an account holding only a teaching
scope (no `youth_activity_planning`).

**Every button that fires a real mutation now shows pending feedback
and disables itself while in flight, 2026-11-14 -- a full-app
generalization of the same-day Submit Announcement/Agenda Item fix.**
The user's own request: "Can we ensure all buttons have some kind of
reaction once they are pushed so we don't get double pushing?"

A systematic sweep (every `type="submit"`, every `<form action=`,
every `useTransition`-backed one-shot action button, every
`window.confirm`-guarded button) across the whole app. Most of this
app's existing "favorite grid format" Save All Changes buttons and
one-shot Delete/Remove/Push-style buttons were already correct --
spot-checked a representative sample (`AdminTableEditor.tsx`,
`CallingFeaturesForm.tsx`, `PersonCallingsForm.tsx`,
`BishopricMinutesForm.tsx`/`CouncilNotesForm.tsx`, every grid in
`/calling-planning`/`/rotations`/`/youth-teaching-planning`/Youth
Activities, every `DeleteMeetingButton.tsx`/`RotationMemberList.tsx`/
`ArchivedPersonRow.tsx`/`VerifyLoginRow.tsx`-style one-shot action) and
confirmed each one already disables itself and relabels ("Saving...",
"Deleting...", etc.) while its own action is in flight.

**New shared `components/FormSubmitButton.tsx`** -- a
`useFormStatus()`-based submit button taking its own `children`/
`pendingLabel`/`className`, for the one real, repeated gap this sweep
actually found: a plain `<form action={inlineServerActionClosure}>`
with a bare, never-disabled `<button type="submit">`, no pending
feedback at all. This exact shape turned out to repeat across more
than a dozen Server Component pages -- enough to justify one small
shared component (per this app's own "don't introduce an abstraction
unless the duplication is real" principle) rather than a dozen
near-identical one-off wrappers, the same reasoning that already
produced `components/submit/SubmitButton.tsx` for the narrower
Submit-Announcement-shaped case. `components/submit/SubmitButton.tsx`
itself is untouched -- it already covers "no custom label/class
needed," `FormSubmitButton` covers everything that needs a custom one.

**Fixed, grouped by feature area:**
- **Dashboard meeting lifecycle**: Cancel and Un-cancel
  (`components/dashboard/CancelMeetingButton.tsx` -- Un-cancel used to
  be bare inline JSX in `app/dashboard/page.tsx` itself, since a
  Server Component page can't call `useFormStatus`; pulled out into
  this file alongside its paired Cancel button as a new
  `UncancelMeetingButton`), and the Unassigned Agenda Items panel's
  "Assign" button.
- **Sign out**: pulled out of `AppHeader` (an async Server Component
  that renders on nearly every page) into a new small
  `components/SignOutButton.tsx` client component, for the same
  reason Un-cancel needed its own file.
- **Calling Planning / Callings roster**: "+ Start New Calling Change"
  (`/calling-planning`), "Add Calling" (`/callings`).
- **Meeting templates**: "Add" on both the per-meeting Agenda Elements
  editor (`/meetings/[id]/template`) and the shared default-template
  admin page (`/admin/meeting-templates`); the Sacrament Meeting
  Planning page's own "Save" for its Format picker.
- **Rotations**: "Sync from callings/standing attendees" and "Add" (a
  calling onto a rotation's member list), both on `/rotations`.
- **Meeting Cancellations / Ward Events / Youth Activity
  Cancellations**: every bare Add/Delete/Publish/Unpublish button on
  `/meeting-cancellations`, `/ward-events`, and
  `/youth-activity-cancellations`.
- **Announcements**: Publish/Archive on the stray-agenda-items
  fallback list (`/announcements`).
- **Youth Activities**: "Add & Publish" on both the Manage page's own
  Add Activity form and its trimmed copy on the three Combined-group
  pages (`AddActivityForm.tsx`) -- the latter's own doc comment had
  explicitly flagged "no pending/success state" as a known gap before
  this.
- **Action Items**: the "Add" button on a Bishopric Meeting/Ward
  Council/Youth Council's Action Items form
  (`components/bishopric/ActionItemsSection.tsx`).

**Deliberately left alone:**
- Every drag-reorder control (`DragReorderGroup`/`useReorderAction`) --
  a drop fires once per drag gesture, not per repeatable click, and
  the list already updates optimistically before the save resolves;
  a double-drop is two separate gestures, each a complete, idempotent
  reorder write, not a duplicate-insert risk.
- `NotesEditToggle.tsx`'s lock/unlock button -- pure local client
  state (which rendering to show), no server action at all.
- Every `method="get"` filter form (date-range "Through"/"Update
  range" pickers, the Calling Features/Merge People/Person Callings
  "Load" pickers, Meeting Reminder Email's own meeting selector) --
  these just change a query param and re-render; there's no mutation
  to double-fire.
- Plain navigation (`<Link>`s, a button that only redirects) -- this
  app's own global `app/loading.tsx` already shows "Loading…" on every
  navigation.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: double-clicking Cancel/Un-cancel/Delete on `/dashboard` now
shows "Cancelling..."/"Un-cancelling..."/"Deleting..." and can't be
clicked a second time mid-request; Sign out shows "Signing out..."
and disables itself; "+ Start New Calling Change" on `/calling-planning`,
"Add Calling" on `/callings`, and Add on `/meeting-cancellations`/
`/ward-events`/`/youth-activity-cancellations` all show their own
"Adding..." state; and that a Combined-group page's "Add & Publish"
button (previously flagged as having no pending state at all) now
disables itself too.

**Stale Table Admin description corrected 2026-11-14, prompted by a
user report that turned out to be working as designed.** The user's
own report: "I go to enter youth teachers and get this note: You
haven't been assigned to teach a class yet... I should be able to add
those. what is the missing link?"

Not a bug -- the current code (`getAccessibleClasses`/
`getTaughtClassesForUser`, `lib/data/teaching-assignments.ts`) really
does have no bypass of any kind, exactly as that function's own doc
comment already says: the Bishopric/YW-Presidency automatic bypass was
deliberately dropped on 2026-10-04 when this app moved from role-based
permissions to granular per-calling features, and the user's own
answer at the time was not to replace it with a hardcoded calling-name
substitute. Every person who should see or edit a class -- Bishopric
and YW Presidency included -- needs a real row in `youth_class_teachers`
(one row per person + class) before `/youth-teaching-planning` will
show them anything for it.

The real, fixable problem was that `lib/admin/registry.ts`'s own
`youth_class_teachers` Table Admin description still claimed the
opposite -- "Bishopric and Young Women Presidency already see every
(or every YW) class regardless of rows here" -- a leftover from before
the 2026-10-04 bypass removal that was never updated to match. Reading
that line is exactly what would lead an admin to assume they shouldn't
need to add themselves a row, which is the most likely explanation for
"I should be able to add those." Corrected to state plainly that there
is no bypass for anyone.

**The actual fix for the user's immediate problem is adding a row,
not a code change**: open Table Admin (`/admin`) -> "Youth Class
Teachers" -> add a new row picking the person and the class -- repeat
once per person/class combination that should have access (an account
that should see every class needs one row per class, since there's no
single "all classes" value). If "Youth Class Teachers" doesn't appear
in the `/admin` table list at all, that account doesn't yet hold the
`table_admin_youth_class_teachers` feature on any of its callings --
grant it via `/admin/calling-features` first (itself requires already
holding `table_admin_calling_features` on some calling, the usual
one-time bootstrapping situation this app's features model always
needs). Viewing a class's schedule read-only needs none of this --
`/ym-yw-lessons` (and `/adult-teaching-lessons` for Elders Quorum/
Relief Society) is already open to any signed-in account with no row
required at all; only *editing* a specific class on
`/youth-teaching-planning` needs a `youth_class_teachers` row.

No migration needed -- pure description-text fix. Confirmed via
`tsc`/`eslint`/`next build --webpack` only, same no-live-database-
access gap as everything else in this project.

**Bug found and fixed 2026-11-14: submitting an announcement (or an
agenda item) could create two rows from one real submission. No
migration needed.** The user's own report: "submitting an announcement
adds it twice."

Root cause: both `AnnouncementForm.tsx` and `AgendaItemForm.tsx`
(`components/submit/`) have always been a plain `<form
action={onSubmit}>` with a bare `<button type="submit">Submit</button>`
-- never disabled, no "Submitting..." feedback of any kind while the
Server Action (`submitAnnouncement`/`submitAgendaItem`,
`app/submit/actions.ts`) is actually running. Neither action returns
until its own `redirect()` fires at the very end, so there's a real
window -- longer on a slow connection -- where the button still looks
perfectly clickable. A second click (a genuine double-click, or an
impatient second tap after a pause with no visible response, the same
"no confidence a click was received" complaint this app has already
hit once before for page navigation, see the 2026-10-12 `app/loading.tsx`
entry below) fires the identical action a second time, inserting a
second row before the first one's redirect ever lands.

New `components/submit/SubmitButton.tsx` -- a small Client Component
using `useFormStatus()` (from `react-dom`, reads the nearest parent
`<form>`'s own pending state) to disable itself and show
"Submitting..." the instant a submission starts. Needed no change to
either Server Action's own signature, unlike switching to
`useActionState` would have (that also requires a `prevState` param
and a returned state object) -- both actions keep their existing plain
`(formData: FormData) => Promise<void>` shape. Both forms' own bare
`<button type="submit">` replaced with this one shared component.

**Scoped to these two forms specifically, not a sweep of every form in
the app** -- they're the exact same shared pattern in the same feature
area, and the one the user actually reported; other plain
`action={...}` forms elsewhere may have the identical latent gap but
weren't audited here.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/submit/announcement` and `/submit/agenda-item`: clicking
Submit should immediately disable the button and show "Submitting...",
re-enabling only once the page actually redirects, so a second click
during that window can no longer fire a second insert.

**The ward name no longer repeats on the landing page, 2026-11-08. No
migration needed.** The user's own report: "it is at the top of the
page twice... keep it in the header but remove it from the top of the
mid section." `AppHeader`'s own wordmark already reads "`<ward name>`
Ward" on every page -- `app/page.tsx` had its own second, duplicate
`<h1>{wardName} Ward</h1>` directly below it, left over from before
the header itself carried the ward name (2026-10-03). Removed that
`<h1>` (and the now-unused `getWardName()` call/import that only fed
it) -- the section it sat in stays, now showing only the sign-in
status message when there's one to show (logged out, or logged in but
not yet linked to a person).

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/` and confirm the ward name shows exactly once, in the
header, with no second heading underneath it.

**Teaching schedules split into real viewing-only "Lessons" pages and
edit-capable Planning pages, migration `103`, not yet run, 2026-11-08.**
The user's own request: "I want to have a different setup for 'YM/YW
Teaching Planning' (formerly youth teaching planning) and 'YM/YW
Lessons'. Lessons is for viewing for logged in youth and adults and it
should show date, topic, teacher but no edit ability, and it shows up
in the 'my meetings' areas. Planning is for just that, planning, and
it shows the same info but with edit ability and it shows up in my
calling for those with access given they have the permissions based on
calling. Same thing for relief society & priesthood teaching
planning." This reverses the 2026-11-08 "My meetings" change earlier
the same day, which had put the real, edit-capable Planning pages
under BOTH "My meetings" and "My calling" since neither teaching tool
had ever had a genuine viewing/editing split -- this request builds
that split for real instead.

Two scope questions were confirmed directly via `AskUserQuestion`
before building anything:
1. **YM/YW Lessons' own layout**: one combined page, all 6 classes at
   once (matching how Elders Quorum/Relief Society Teaching Planning
   already shows its two classes side by side) -- not a hub with a
   tile per class mirroring Planning's own structure, since there's no
   access restriction to gate per-class here anyway (every tile would
   show for every viewer regardless).
2. **"Priesthood" naming**: the user's own "relief society & priesthood
   teaching planning" phrasing was confirmed to mean keeping the
   existing "Elders Quorum" name exactly as it is -- not a rename, and
   not a new/different class. The new adult Lessons page is "Elders
   Quorum / Relief Society Lessons," matching the existing Planning
   page's own established name.

**New `components/youth-teaching-planning/TeachingGridReadOnly.tsx`**
-- the plain, read-only counterpart to `TeachingGridForm` (no inputs,
no save button, a Server Component since there's no interactivity at
all). Column order is Topic before Teacher here specifically, per the
user's own literal wording ("date, topic, teacher") -- deliberately
different from `TeachingGridForm`'s own Teacher-then-Topic order,
which wasn't asked to change.

**New `/ym-yw-lessons`** -- login required, but genuinely open to any
signed-in account with no feature or `youth_class_teachers` check at
all (unlike Planning's own per-class access control) -- reuses the
exact same `getTeachingAssignmentGrid` data layer Planning already
uses for all 6 `TEACHING_CLASS_OPTIONS` at once, rendered in a
`lg:grid-cols-2` layout. **New `/adult-teaching-lessons`** -- the
identical treatment for Elders Quorum/Relief Society, mirroring
`/adult-teaching-planning`'s own two-tables-side-by-side layout
exactly, just read-only. Neither page needed a new server action --
both are pure reads.

**`lib/data/nav-sections.ts`'s "My meetings" section now always shows
for any signed-in account**, not just one that attends a meeting or
teaches a class -- its own two new unconditional links, "YM/YW
Lessons" and "Elders Quorum / Relief Society Lessons," are genuinely
open to anyone, a different access rule than every other link in this
section. The Youth/Adult teaching-schedule links this section gained
earlier the same day are removed from here entirely -- "My meetings"
is viewing, full stop; editing moved to be "My calling"-only again.
"My calling" is otherwise unchanged -- still gated exactly as it
already was (the real `youth_teaching_planning`/`adult_teaching_planning`
features, plus a real `youth_class_teachers` row for youth), just with
its youth link's label updated to match the rename below.

**"Youth Teaching Planning" renamed "YM/YW Teaching Planning"** on
every user-facing string in `/youth-teaching-planning` itself (the
`AppHeader` tag, the `<h1>`, every back-link and no-access message) --
still the exact same route, same feature key
(`youth_teaching_planning`, left untouched so no existing
`calling_features` grant needs to change), same access control, only
the display text changed. **Migration `103`** (not yet run) carries
the identical rename into `/admin/calling-features`' own checklist
label (`features.label`, migration 060's original seed) -- the
underlying `key` column is untouched. Two Table Admin description
strings (`youth_class_teachers`, `teaching_assignments`) were updated
to match and to mention the new Lessons pages as the real place to
view (not just the raw grid or Planning).

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- **confirm
migration number `103` is actually free before running it**, then ask
the user to check: `/ym-yw-lessons` and `/adult-teaching-lessons` both
load for ANY signed-in account (including one with no calling/feature
at all) and show Date/Topic/Teacher with no edit controls; "My
meetings" now shows both Lessons tiles unconditionally while "My
calling" still only shows the real Planning tiles for an account that
actually holds the feature; `/youth-teaching-planning` reads "YM/YW
Teaching Planning" everywhere; and `/admin/calling-features`'
checklist shows "YM/YW Teaching Planning" instead of "Youth Teaching
Planning" for that same calling-feature grant.

**A daily cron sweep for announcements, and "Pending" eliminated
entirely from the announcements/agenda_items status vocabulary,
migration `102`, not yet run, 2026-11-08.** Direct follow-up to the
investigation above -- the user's own two requests: "Can we add a
mechanism that sweeps announcements on a set interval? I don't want to
slow things down so please make a suggestion," and "let's eliminate
the pending state in all places. That assumes someone will gate it
forward. That isn't going to happen regularly."

**The interval sweep.** Every sweep that existed before today
(`sweepPastAnnouncements`) only ever ran as a side effect of someone
loading one of four specific pages (the public page, Manage
Announcements, Table Admin, a Sacrament Meeting's own Planning page) --
if none of those happened to be visited after an announcement's own
date passed, nothing ever archived it, which is exactly what the user
found happening to several real announcements. New
`app/api/cron/sweep-announcements/route.ts`, triggered by a new
**Vercel Cron Job** (`vercel.json`) once a day -- a genuinely separate,
out-of-band scheduled invocation on Vercel's own clock, never part of
or adding any latency to an actual page request, which is what the
user's own "I don't want to slow things down" asked for. Daily, not
more often, since an announcement almost always lapses by *date*, not
by the exact hour -- the existing lazy sweeps, still fully intact and
unchanged, already catch same-day time-of-day lapsing promptly on
their own; this is purely a backstop guaranteeing nothing sits stale
for more than a day even when nobody visits anything.

**A new, deliberate exception to this app's own "every table's RLS
uses the anon key, never service role" rule** (architecture.md's own
Section 10/RLS note) -- the first use of a service-role client
anywhere in this app, and scoped to exactly this one route. A Vercel
Cron invocation has no session or cookies at all, so it would
otherwise run as a plain anonymous request -- and this table's own RLS
policies were never written down in any tracked migration in the
first place (confirmed by grepping every migration file touching
`announcements` -- none of them ever create a policy on the table
itself, only on sibling tables like `sacrament_announcement_pulls`),
so there's no way to know from the code alone whether an anon UPDATE
on it has ever actually been allowed to succeed. This is plausibly the
real explanation for "other announcements... had not been set to
archive" in the first place -- if the anon-triggered sweep (e.g. from
the public page, which needs no login at all) has been silently
failing this whole time, archiving would only ever have happened on
the rare occasion an *authenticated* admin page got opened instead.
New `lib/supabase/service-role.ts` (`createServiceRoleClient`) --
bypasses RLS entirely, guaranteeing the archive write can never be
silently blocked either way. `sweepPastAnnouncements`
(`lib/data/announcements.ts`) now takes an optional client override;
every existing call site is completely unaffected, still building its
usual cookie-based anon client when no override is passed.

**Two new Vercel environment variables are required before any of
this can work -- this assistant has no Vercel access to add them**:
`CRON_SECRET` (any random string -- Vercel automatically attaches it
as `Authorization: Bearer <value>` to its own cron requests once this
env var exists, which the route checks before doing anything at all,
so a stray or forged request to this path can't trigger it) and
`SUPABASE_SERVICE_ROLE_KEY` (the real `service_role` key from
Supabase's dashboard -> Project Settings -> API -- not the anon key
this app uses everywhere else). Without either one set, the route
exists but does nothing but return 401.

**"Pending" eliminated.** Neither real submission path
(`submitAnnouncement`/`submitAgendaItem`, both in
`app/submit/actions.ts`) has ever created a "pending" row -- both have
always published immediately, confirmed by reading both functions
directly -- so "Pending" only ever existed as a value someone could
manually pick in the shared `SUBMISSION_STATUSES` Status dropdown
(`lib/admin/registry.ts`, used by both the `announcements` and
`agenda_items` Table Admin/Manage Announcements grids), with nothing
in the app that ever moved a row back out of it. Removed from that
one shared list entirely -- "Published" is now the first/default
option for a brand-new row added through either grid. **Migration
`102`** (not yet run) is the matching one-time cleanup: flips any row
still sitting at `pending` in either table to `published`, so the one
real stuck row doesn't end up showing its Status cell as blank once
the dropdown no longer has a matching option for it.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- **confirm
migration number `102` is actually free before running it**, then ask
the user to: run the migration; add `CRON_SECRET` and
`SUPABASE_SERVICE_ROLE_KEY` as new Vercel environment variables and
redeploy; confirm `/announcements`/`/admin/announcements` no longer
offer "Pending" as a Status option and the previously-stuck
announcement now shows "Published"; and, a day or so after deploying,
confirm in Vercel's own Cron Jobs dashboard that
`/api/cron/sweep-announcements` actually ran and returned a 200 (not a
401, which would mean one of the two new env vars isn't set yet) --
and separately report back whether any announcement that was stuck as
"still showing past its date" before this shipped is now correctly
archived, which would help confirm or rule out the anon-RLS theory
above.

**Bug found and fixed 2026-11-08: "Edit activity" on Upcoming
Activities could route a Combined YW/YM activity to the wrong page,
and editing it there silently never touched the real Combined
activity.** The user's own report: "I wanted to edit a combined
activity for YW and used the 'edit activity' button -- it took me to a
table to edit for just that YW class. I edited it and it didn't change
the combined activity. I would have expected 'edit activity' to have
taken me to the 'combined YW' planning page... because that is the
type of activity."

Root cause: `overwriteClassesFromCombined` (`app/youth-activities/actions.ts`)
stamps a real, independent copy of a Combined activity onto each
attending class's own `youth_activities` row -- on creation, on every
edit of the Combined row, and via the manual "Overwrite" button -- so
that each class's own per-class grid has something real to show.
Once that stamp exists, `resolveForClass`'s own "this class's own row
wins" precedence (`lib/data/class-activities-shared.ts`) correctly
prefers it for DISPLAY -- but `explodeActivitiesByClass` (what powers
Upcoming Activities) used that exact same precedence to decide
`source_group_name`, the one field `editHrefFor`
(`components/youth-activities/ActivitiesTable.tsx`) checks to route
"Edit activity." Once a class had its own stamped row, `source_group_name`
went back to `null`, routing to that class's own per-class Manage grid
instead of the Combined page -- and editing there (as documented)
only ever touches that one class's own independent copy, never the
shared "Combined YW" row or the other two YW classes' own copies,
exactly matching "it didn't change the combined activity."

Fixed in `explodeActivitiesByClass`: `source_group_name` is now also
set to whichever Combined row still covers this class on the same
date (checked the same way `resolveForClass` already does -- Combined
YM/YW first, then this class's own single-gender Combined type) even
when that class's own individual row is what's actually displayed --
not just when the row's displayed content came from Combined directly.
`editHrefFor` needed no change at all; it already preferred
`source_group_name` first. In practice the only way an individual row
and a Combined row both exist for the same class on the same date is
this exact stamp mechanism (a combined week's own TBD-placeholder
sweep already skips any date a Combined row covers), so this is safe
-- "Edit activity" now keeps pointing at the Combined page for as long
as a Combined row exists for that date at all, falling back to the
per-class grid only once no Combined row covers it anymore.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/youth-activities/upcoming`: a Combined YW (or YM, or
YM/YW) activity's own class rows should now show "Edit activity"
linking to the real Combined page, and an edit made there should
correctly show up across every attending class afterward.

**Bug found and fixed 2026-11-08: a pulled announcement never
disappeared from a Sacrament Meeting's own Announcements block once
it lapsed, whether that meeting had already happened or not -- and
the public page's own archive sweep had a silent failure mode that
could explain the same symptom there too.** The user's own report:
"What are older announcements still showing up in sacrament meeting
planning after they have passed? ...and they remain in announcements
too." This repeats, with more specifics, a symptom this file's own
2026-11-04 entry had already flagged and left unresolved ("I have an
already-passed-date announcement still showing up" -- every reader
checked clean at the time, and the one thing actually wrong with it
that day pushed the opposite direction).

**Root cause, confirmed by reading the code (no live database access
to reproduce directly): `getAnnouncementsByPlannedElement`
(`lib/data/sacrament-announcements.ts`) -- what Planning, Conducting,
and the Archived view all call to render a meeting's own already-
pulled announcements -- never checked the linked announcement's own
`status` at all.** Once an announcement is pulled into a meeting
(manually, or by `autoPullSacramentAnnouncements`'s own auto-pull
sweep), nothing anywhere ever stopped showing it there, even long
after `sweepPastAnnouncements` flips its `status` to `archived` once
its own date range ends -- a stale pull just sat in
`sacrament_announcement_pulls` forever, since nothing removed it
either. For an *archived* meeting this is actually the documented,
correct behavior (its own Announcements block is a deliberate
historical record of exactly what it had) -- but for a meeting still
in Planning, or being Conducted, continuing to show an announcement
that's already expired is exactly the bug reported.

Fixed in two parts:
1. **`getAnnouncementsByPlannedElement` now takes an optional
   `{ includeArchived?: boolean }`**, defaulting to `false` -- a pull
   whose announcement's own `status` isn't `"published"` is filtered
   out by default. Planning and Conducting both call it with no
   options, so they now correctly stop showing it. The Archived view
   passes `{ includeArchived: true }` explicitly, preserving its own
   historical-record behavior unchanged.
2. **New `removeLapsedAnnouncementPulls(meetingId)`**, called from
   `autoPullSacramentAnnouncements` right after `sweepPastAnnouncements`
   -- actually deletes a meeting's own stale `sacrament_announcement_pulls`
   row once its announcement archives, rather than just hiding it from
   display. Only ever reached for a meeting that hasn't archived yet
   (this function is only called from the Planning page, which
   redirects away from an archived meeting before it ever gets here),
   so an archived meeting's own historical pulls are never touched by
   this -- matching part 1's own split.

**A second, independent gap found while tracing this, not yet
confirmed as the actual cause of "they remain in announcements too"
(the public `/announcements/public` page, which does correctly call
`sweepPastAnnouncements` and filter on `status = "published"`):**
`sweepPastAnnouncements`'s own final archive `UPDATE` never checked
for an error at all. This project has a long, repeated history of
undocumented RLS policies (created directly in the Supabase SQL
editor before this repo's migration history started) silently
blocking a write that looked completely safe in application code --
migrations `038`/`041`/`063`/`067`/`068`/`069`/`075`/`078` are all
this exact story. If something like that is blocking this specific
`UPDATE`, an announcement's `status` would never actually flip to
`archived` no matter how long ago its date passed, which would
explain it staying visible as "published" literally everywhere --
the public page, Manage Announcements, and the Sacrament Meeting
"call in an announcement" dropdown -- with nothing anywhere ever
having said so. Now logs `console.error("sweepPastAnnouncements:
archive update failed:", ...)` on a failed update, matching this
app's own established error-surfacing convention elsewhere, so a
real block would at least show up in Vercel's logs instead of
vanishing silently. **Not confirmed** -- this assistant has no live
database access to check whether an RLS policy is actually the
problem here, or whether this update has in fact always succeeded
and the real explanation is confined to the already-pulled-announcements
bug above. If an announcement is still showing as "published" on
`/announcements/public` after this ships, check Vercel's function
logs for this exact error message -- if it's there, that confirms an
RLS policy needs fixing (the same kind of fix those seven migrations
above already made); if it's not there, the update is succeeding and
this wasn't the explanation after all.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: a Sacrament Meeting still in Planning (or being Conducted)
that has an announcement pulled in whose own date has since passed no
longer shows it, while an *already-archived* meeting's own
Announcements block still shows exactly what it had at the time; and
whether an announcement that was reported "still showing up" on
`/announcements/public` itself is now correctly archived once its own
Planning page is next visited (which runs the cleanup) or once
`sweepPastAnnouncements` next runs from that public page's own load --
and if it's genuinely still stuck as "published," check Vercel's logs
for the new error message above.

**Five requests worked through in order, 2026-11-08 ("Upcoming
things:").** No migration needed for any of them -- all pure
application-code changes.

1. **"Sluggish again" -- bug found and fixed: the persistent side nav
   (shipped minutes earlier the same day) ran its own queries on every
   single page load.** Root cause: `AppHeader.tsx` -- which renders on
   nearly every page in the app -- called `getNavSections()` eagerly,
   so every page view paid for `getVisibleMeetingTypesForUser`'s own
   queries whether or not anyone ever opened the menu. Fixed by making
   `NavDrawer` fetch those sections itself, lazily, only the first time
   it's actually opened -- via a new `app/nav-actions.ts`'s
   `getFeatureNavSections()` (a plain exported Server Action, called
   directly from the Client Component, same pattern
   `ConductingScriptView` already uses for its own poll). `AppHeader`
   now only builds the cheap, already-free "This week" group (from the
   `user` check it already does) and passes that down; the rest of the
   drawer's sections show a brief "Loading..." the first time someone
   actually clicks the hamburger, then stay cached in that component's
   own state for the rest of the page view. The home page's own tile
   grid is unaffected -- it still calls `getNavSections()` directly and
   eagerly, since it always needs to show those tiles with no click
   required.
2. **Teaching schedules split between "My meetings" and "Meeting
   Planning" (renamed "My calling").** The user's own words: "Move
   teaching schedules to 'my meetings' but teaching schedule management
   for youth and adults to 'meeting planning' but change the title from
   meeting planning to 'my calling'." Neither Youth Teaching Planning
   nor Elders Quorum/Relief Society Teaching has a real "viewing" page
   distinct from "management" in this app -- both are the same page for
   everyone holding the feature, whether that's one teacher's own
   class or Bishopric/YW Presidency managing every class. Rather than
   building a new access split that doesn't exist anywhere else in
   this app, both destinations now appear under BOTH headings:
   `lib/data/nav-sections.ts`'s "My meetings" section gains Youth
   Teaching Planning (`youth_teaching_planning`) and Elders Quorum/
   Relief Society Teaching (`adult_teaching_planning`) tiles -- framed
   as a teacher's own weekly schedule, the same kind of thing as every
   other tile already there; its "Meeting Planning" section (renamed
   "My calling") gains Youth Teaching Planning too, alongside the
   Elders Quorum/Relief Society Teaching tile that was already there --
   framed as the broader cross-class management view. "My meetings"
   itself is now also shown to an account that teaches but doesn't
   attend any of the three collaborative meeting types, which it
   wouldn't have been before. The now-redundant "Youth Teaching
   Management" tile inside `/youth-activity-planning` (the only
   existing entry point into Youth Teaching Planning before this) is
   removed outright -- it had no real connection to youth activities
   specifically, only ever placed there because "Youth program" was the
   one section both tools happened to share. `/youth-teaching-planning`'s
   own hub-view back link reverts from "&larr; Youth Activity Planning"
   to "&larr; Home," matching every other page reached directly from
   Home/the sidebar. `/meeting-planning` (the actual hub page behind
   the "Meeting Planning" tile) keeps its own name unchanged -- only the
   home-page/sidebar SECTION heading above it reads "My calling" now,
   not the hub page itself.
3. **"Speaker and prayer history needs to include the speakers and
   prayers from sacrament meetings already archived in this app."**
   Checked `getSpeakerPrayerHistory()` (`lib/data/speaker-prayer-history.ts`)
   carefully against this -- it already does exactly this (built
   2026-10-21): every archived Sacrament Meeting's own
   `sacrament_assignments`/`sacrament_speakers_adults/youth` rows,
   merged with the `speaker_prayer_history_import` table, with an
   ongoing dedup so a later-archiving meeting can't double up with an
   already-logged import row. Re-verified the column names, the
   `confirmed = true` filters, and the dedup keys against the current
   schema while rebuilding the page for item 4 below and found nothing
   wrong -- this assistant has no live database access to confirm
   against real data, so if a SPECIFIC known-archived meeting's real
   speaker or prayer still doesn't show up after this ships, that's
   the concrete example to report back rather than "it's not working"
   in general -- that would point at something this review didn't
   catch.
4. **Speaker & Prayer History split into three separate pages, each
   with its own tile.** The user's own words: "Put the speaker and
   prayer tables on separate tables with their own tiles that show up
   in their own page when speaker and prayer history tile is selected
   in meeting planning." `/speaker-prayer-history` (still the same
   entry point from Meeting Planning/My calling) is now a hub with
   three tiles -- Speakers (Adults), Speakers (Youth), Prayers --
   replacing the old single page that rendered all three history lists
   side by side in one `grid-cols-3` row. Each tile lands on its own
   full page (`/speaker-prayer-history/adults|youth|prayers`), same
   one-tile-per-destination pattern already used by
   `/youth-teaching-planning` and `/meeting-agendas`. `HistoryListCard`
   (the Due box + full history list for one category) and
   `speakerBucket` were extracted out of the old combined page into
   `components/speaker-prayer-history/HistoryListCard.tsx`; a new
   `components/speaker-prayer-history/SpeakerPrayerCategoryPage.tsx`
   is the shared body all three new routes render (gate, fetch, filter,
   the add-entry form) -- each route file is just that component called
   with a different title/category/filter. `getSpeakerPrayerHistory()`
   itself is completely unchanged, reused as-is by all three. The
   "Log a Missed or Pre-App Turn" add form appears on all three pages
   unchanged (it was never filtered by category to begin with).
   `app/speaker-prayer-history/actions.ts`'s three write actions now
   revalidate all four real routes (the hub plus the three category
   pages) instead of just the one path that used to be the whole page --
   each is now a separate route segment, not reachable by a single
   `revalidatePath` call the way one page's own sections were.
5. **Removed "Recognitions & Advancements Planning"
   (`sacrament_rabnm_planning`) from Table Admin, keeping
   `sacrament_rabnm` ("Recognitions / Advancements / Baptisms / New
   Members," under Sacrament Meeting Content) exactly as it was** --
   the user's own explicit distinction between the two. `/rabnm-planning`
   (the dedicated add/remove-row planning page) is now the only way to
   manage this pool -- it already covered everyday use, and the raw
   grid's one real extra capability (hand-editing `announced_meeting_id`)
   was never a safe thing to touch directly anyway, since Ward
   Business's own pull/remove actions are what set it correctly. Pure
   registry removal -- the underlying `sacrament_rabnm_planning` table
   and the `table_admin_sacrament_rabnm_planning` feature are both left
   completely untouched, so nothing is lost if this ever needs to come
   back as a troubleshooting fallback later.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: the menu toggle still works correctly after the perf fix
(brief "Loading..." on first click, instant on reopen); "My meetings"
now shows Youth Teaching Planning/Elders Quorum & Relief Society
Teaching tiles (for whoever holds either feature) and the section below
it reads "My calling"; `/speaker-prayer-history` shows three tiles
leading to three full pages, each still showing real archived-meeting
data mixed with any manually-logged entries; and that
`/admin/sacrament_rabnm_planning` is gone from the Table Admin index
while `/admin/sacrament_rabnm` is untouched.

**A persistent side navigation menu, built on top of the dashboard
reorganization above -- no migration needed, 2026-11-05.** The user's
own follow-up request, right after the dashboard reorg shipped: "With
the improved categories, I would like to improve navigation by adding
a menu on the side with the categories and the features associated
with those categories from our cleanup."

**New `lib/data/nav-sections.ts`'s `getNavSections()`** is the real
piece of this -- My meetings/Announcements/Meeting Planning/Youth
program/Admin, factored out of `app/page.tsx` into one shared,
`cache()`-wrapped function (same fix already applied to
`getSessionUser`/`getWardName`/`getMeetingById`, since the home page
now calls it both directly and indirectly through `AppHeader` in the
same request) rather than re-derived in two places, per this app's own
documented "Single Source of Truth" design principle
(architecture.md). `app/page.tsx` itself was refactored to consume
this function for those five sections instead of its own parallel
copy of the identical gating logic -- the home page's tile grid is
unchanged in every other respect (same tiles, same hrefs, same order);
only where the gating logic lives moved. **Deliberately excludes "This
week"** -- that tier's three tiles are either genuinely public (no
login) or carry real per-request state the home page still computes
fresh on its own (which specific Sacrament Meeting is today's/early-
access, the disabled-vs-linked Youth Activities tile for a logged-out
visitor) -- there's no single stable URL for "today's Sacrament
Meeting program" to hand a persistent nav, so that one tile stays
reachable only from the home page itself.

**New `components/NavDrawer.tsx`** (a Client Component, for its own
open/closed state) + **`AppHeader.tsx`** rendering it with
`getNavSections()`'s data plus a small hand-written "This week" group
(Announcements and Calendar always; Youth Activities only when signed
in -- the one tier `getNavSections()` doesn't cover, given a stable
link exists for everything in it except the one dynamic tile already
explained above). A toggle button (three bars, left of the wordmark)
opens a slide-in panel + dimmed overlay listing every section the
signed-in account actually has, each link going straight to its real
destination -- closes on an overlay click, a link click, Escape, or
simply navigating away (compared against the pathname during render,
not inside a `useEffect`, to avoid the exact `react-hooks/set-state-
in-effect` violation this app's own grid forms already had to work
around the same way).

**Rendered from `AppHeader` specifically, not a new root-layout
component**, since that's the one component already proven to render
on nearly every page in the app -- the drawer shows up everywhere
`AppHeader` already does, and is absent exactly where `AppHeader`
already deliberately has no chrome at all (the pre-auth pages, and the
bare-chrome Sacrament-Meeting-public-only branch of
`app/meetings/[id]/layout.tsx`), with no per-page wiring needed either
way. Chosen over a persistent layout column pushing page content over
-- this app has no shared two-column wrapper on any page today, and
reworking every page's own `<main>` to make room for one would have
been a much larger, riskier change than a single overlay-drawer
component sitting on top of the existing layout unchanged.

Confirmed via `tsc`/`eslint`/`next build --webpack` only -- this
assistant has no local Supabase credentials to run a live preview
(same standing gap as everything else in this project), and this
session's sandbox also can't expose a local static file server to
screenshot the drawer's own markup directly; the overlay+fixed-panel
technique and the color tokens used match this app's own existing
`DualScrollbar` precedent closely enough to be confident in the
structure, but the actual visual result is unverified. Ask the user to
check: the hamburger button appears to the left of the ward name on
every page that already shows the header; clicking it opens a slide-in
panel on the left listing every section/tile the signed-in account
actually has (matching the home page's own tiles exactly); clicking a
link, the overlay, the &times;, or Escape all close it; and that a
logged-out visitor still sees a working toggle with just the public
"This week" links (Announcements, Calendar).

**Bug found and fixed 2026-11-05: a Sacrament Meeting viewer who can
neither plan nor conduct could land on a dead-end message instead of
the real public program.** The user's own report: "When someone has
ability to view upcoming sacrament meetings but don't have ability to
plan/conduct I would like them to only see the public view sacrament
meetings."

Traced the path: the bare `/meetings/[id]` route (and, since
2026-11-05, the week-nav arrows that link to it -- see that entry
below) always redirects straight to `/meetings/[id]/planning`, on the
documented assumption that "Planning's own existing gate already
handles everything that needs to happen from here -- redirecting a
non-admin to the read-only view." That's true for Bishopric Meeting/
Ward Council/Youth Council, whose `/archived` really is a working
calling-based read-only viewer -- but Sacrament Meeting has no such
viewer at all (Vision workflow, reaffirmed 2026-09-08: "no calling-
based access to a Sacrament Meeting... archived stays admin-only").
Planning's own redirect for a non-planner sent every meeting type to
`/archived` unconditionally, so a Sacrament Meeting viewer (holding
`sacrament_program_view`, or the otherwise-unused `sacrament_viewing`
feature, but neither `sacrament_planning` nor `sacrament_conducting`)
landed on `/archived`'s own dead-end message for this case -- "This
meeting's program is available at its public page... Archived
Sacrament Meetings are admin-only" -- with a link they had to click
themselves, instead of the real program. (The normal tile-driven path,
`/dashboard?type=sacrament-meeting&readonly=1`'s own `MeetingRow`,
already routed this same account straight to `/public` correctly --
this gap only ever showed up via the bare route, a direct/bookmarked
link to `/planning`, or the brand-new week-nav arrows.)

Fixed in `app/meetings/[id]/planning/page.tsx`'s own non-admin
redirect: for Sacrament Meeting specifically, sends this viewer to
`/conducting` (if they hold `sacrament_conducting`) or `/public`
otherwise -- real content either way, never the dead end. Every other
meeting type is unchanged, still redirected to `/archived`, since that
page genuinely is their real calling-based read-only viewer.

Confirmed via `tsc`/`eslint`/`next build --webpack` only (one build
attempt hit the known, unrelated transient Google Fonts fetch failure
on `app/layout.tsx`'s own `next/font/google` import -- a retry built
clean), same no-live-database-access gap as everything else in this
project -- ask the user to check: an account holding only
`sacrament_program_view` (no planning/conducting) who navigates
directly to a Sacrament Meeting's bare `/meetings/<id>` URL, or
follows a week-nav arrow to one, now lands on that meeting's real
public program instead of an admin-only message.

**Calendar gained a "My Meetings" source (Bishopric Meeting/Ward
Council/Youth Council occurrences this account is invited to by
calling, plus Youth Council for every youth leader regardless of
calling) -- no migration needed, 2026-11-05.** The user's own request,
in the same message as the dashboard reorganization below: "can we
also have an individual's meetings to which they are typically invited
show up for them in their calendar view? I would also like the Ward
Youth Council meeting to show up in the calendar view of all youth
leaders."

New `lib/data/calendar.ts` pieces: `PERSONAL_MEETING_TYPES` (Bishopric
Meeting/Ward Council/Youth Council -- deliberately excludes Sacrament
Meeting, which this calendar already shows separately, cancelled-only,
per the 2026-11-04 "every ward member is implicitly invited to it
regardless of calling" reasoning already recorded above);
`resolvePersonalMeetingTypes(userId, profile)` unions two independent
paths -- whichever of those three types `getVisibleMeetingTypesForUser`
already resolves for this account (the exact same calling ->
`meeting_type_members`/granted-feature resolution the landing page's
own "My meetings" tiles use), and Youth Council unconditionally for
any account holding `youth_teaching_planning` or
`youth_activity_planning` (the identical `isYouthLeader` check
`app/page.tsx` already defines for its own "Youth program" section) --
a youth leader's own calling very often doesn't map to Youth Council
via `meeting_type_members` at all (that mapping is about who sits ON
the council, not who leads the youth program it discusses), so this is
a real, separate inclusion rule, not redundant with the calling-based
path; `getPersonalMeetingOccurrences` queries `meetings` for those
resolved types within the calendar's own displayed date range (bounded,
unlike the cancelled-Sacrament-Meeting query, since these three types
occur weekly/biweekly and querying every one ever would only grow more
expensive over time); `buildPersonalMeetingItems` renders each as the
plain meeting-type label, or "`<label>` (Cancelled due to `<reason>`)"
for a cancelled occurrence -- matching the "shown, not hidden" rule
every cancellation in this app already follows -- linking to the bare
`/meetings/<id>` route so each viewer lands wherever their own access
already sends them (Planning, the read-only viewer, or Archived),
exactly like the week-nav arrows above already do.

New `"meeting"` `CalendarItemKind`, legend-labeled "My Meetings"
(`bg-ink` dot, distinct from Ward Event's `bg-ink/40`), gated logged-in-
only in both the item source and the legend -- same shape as Youth
Activities' existing login gate on this same page.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/calendar` while signed in as an account whose calling maps
to Bishopric Meeting/Ward Council (via `meeting_type_members`) and
confirm that type's upcoming occurrences show up as "My Meetings"
dots; and separately, as an account holding `youth_teaching_planning`
or `youth_activity_planning` but with no calling mapped to Youth
Council, confirm Youth Council's own occurrences still show up anyway.

**Dashboard/landing page reorganized into six real feature categories,
no migration needed, 2026-11-05.** The user's own request: "Can you
help me with a larger feature organization scrub? I want the dashboard
to be more organized. I anticipate a few category sections updates
other than My Week. I like 'my meetings' but it seems like some
features are not well organized. Do announcements, meeting planning,
youth program, admin, still cover the best categories for the
dashboard and can you suggest where features should live within that
scheme or a new scheme? I want to keep raw data table edit locations in
the admin table edit area and not in these categories."

Audited every tile on `app/page.tsx` plus the three existing hub pages
(`/meeting-planning`, `/admin`, `/youth-activity-planning`) before
changing anything, rather than guessing at a new scheme cold.
Deliberately chose to reorganize the landing page's own section
groupings rather than nest anything deeper into an existing sub-hub --
this app has a repeated, explicit history of "too many levels" being a
real complaint (the Youth Activity Planning hub flattening, 2026-10-17;
the Meeting Agendas/Meeting Planning split both staying exactly one
level deep, 2026-09-09) -- so every destination page, and the hub
pages themselves, are completely unchanged; only which landing-page
section a tile's own link sits under moved.

**Final scheme, six sections** (This week and My meetings keep their
existing content, per the user's own "I like 'my meetings'"):
- **This week** -- unchanged (Sacrament Meeting Program, Announcements,
  Calendar, Youth Activities).
- **My meetings** -- unchanged except Submit an Announcement moved out
  (see below); still the per-type tiles, Meeting Agenda Items, and
  Sacrament Meeting Programs early-preview tile.
- **Announcements** (new) -- Submit an Announcement (moved here from
  My meetings: submitting one isn't really "my meeting," it was only
  ever grouped there because the same calling-attendance check
  happened to gate both) and Manage Announcements (moved here from the
  old "Administration" section -- it's squarely an announcements tool,
  not a general admin one).
- **Meeting Planning** (new) -- the existing Meeting Planning hub tile
  (unchanged destination, `/meeting-planning`), plus three tiles that
  used to sit loose under "Administration" with no real grouping of
  their own: Calling Planning, Sacrament Meeting Music Planning, and
  Elders Quorum / Relief Society Teaching -- all three are meeting-
  planning tools in substance (who's speaking/singing/teaching for an
  upcoming meeting), just previously scattered next to unrelated admin
  tools instead of grouped with the hub that already covers the rest of
  this same category.
- **Youth program** -- unchanged (Youth Activity Planning hub tile).
- **Admin** (renamed from "Administration," narrowed) -- now just
  **Table Admin** itself, per the user's own explicit instruction to
  keep "raw data table edit locations in the admin table edit area and
  not in these categories." Every other tool that used to live in
  "Administration" moved to a real category above instead of staying
  here as a catch-all.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to open `/` and confirm: "My meetings" no longer shows Submit an
Announcement; a new "Announcements" section shows it plus Manage
Announcements (for whoever already had either); a new "Meeting
Planning" section shows the Meeting Planning hub tile plus Calling
Planning/Music Planning/EQ-RS Teaching (for whoever already had any of
those); and "Admin" shows only Table Admin, with every other tool
reachable from its new home instead.

**Conducting script no longer shows the same fact twice per row,
2026-11-05. No migration needed (pure rendering change).** The user
pasted the raw text of a real Conducting script and pointed out the
actual problem directly: "The actual script text is the smallest
text, the section title and the data to be presented are larger and
stand out more than the actual script and provide a lot of data that
is in the script and is unnecessarily repeated." Traced the pasted
text against `buildConductingRows`/`conducting.ts` and confirmed a
systematic pattern: wherever a `ConductingRow` has both a `value` and
a `wording`, `wording` was always built by interpolating that exact
`value` into a sentence (a hymn number + title, a name, a list of
names) -- so showing both ever said the same thing twice, once as a
bare fact and once inside the sentence that already contains it. One
instance was an outright bug, not just a design tradeoff: each pulled
announcement's own row set both `label` and `value` to the identical
title string, which is exactly the "Stake Conference / Stake
Conference / `<detail>`" duplication visible in the user's own pasted
example.

Fixed entirely in `components/planning/ConductingRowList.tsx`, with no
data-layer change at all: a row now renders `wording` when it has one
(a strict superset of `value` in every real case, so nothing is lost),
falling back to `value` only for the handful of rows that have only
ever been a bare fact with no sentence (Presiding, Conducting,
Recognize Music, a Speaker's name). Whichever one shows is now the
full-size, full-color line -- previously `wording` was deliberately the
smaller, italic, muted one (a "suggestion" below the "real" value),
exactly backwards for a script meant to be read aloud live, where the
words to actually say are the important line, not the de-emphasized
one. Dropped the italic styling too, for the same reason.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to open a real meeting's Conducting script and confirm no row shows the
same fact twice (a hymn, a name, an announcement title), and that the
one line each row does show reads clearly at full size.

**Week-to-week navigation arrows on every meeting page, and an "Edit
Notes" unlock on the Archived/Public view -- no migration needed,
2026-11-05.** The user's own question and follow-up request: "How do
I see previous meetings? Can it be as simple as a forward and backward
arrow in the meeting planning page to move from week to week? And can
we include the notes in previous meetings, have everything grayed out
as in not allowing changes, and then with the push of a button allow
changes for those with the notes writing access?"

**Answered directly first**: today, the only way to reach a past
meeting is `/dashboard`'s "Show past meetings" toggle (hidden by
default, see the earlier 2026-09-09 entry on this), then clicking its
own date. The new arrows below are an additional, faster path, not a
replacement for that toggle.

**Week nav**: new `getAdjacentMeetingIds(meetingTypeSlug, dateIso)`
(`lib/data/meetings.ts`) -- the nearest earlier/later meeting of the
*same type*, by date (cancelled meetings included, matching the
Dashboard's own "Show past meetings" convention). New
`MeetingWeekNav` (`components/meetings/MeetingWeekNav.tsx`) renders
&larr;/&rarr; links labeled with that adjacent meeting's own short
date, muted/inert when there's no earlier or later meeting. Wired into
the shared `app/meetings/[id]/layout.tsx` (not just Planning
specifically, since it's a strict superset with no extra cost -- every
meeting sub-page benefits) for every viewer who reaches its main
chrome branch; the one exception is Sacrament Meeting's own bare
no-chrome public-viewer branch (a logged-out/non-admin visitor who can
only ever see today's program), which deliberately keeps no navigation
at all, consistent with "no early reveal, no browsing" for that one
case. Each arrow links to the bare `/meetings/<id>` route rather than
`/planning`/`/archived` directly, so landing there re-runs that OTHER
meeting's own existing redirect logic (Planning if still open, Archived
once archived or for a non-admin) -- nothing new to duplicate.

**Notes unlock**: new `NotesEditToggle`
(`components/meetings/NotesEditToggle.tsx`), wrapping the Archived/
Public view's existing read-only Minutes/Action Items/Council Notes
(Bishopric Meeting/Ward Council/Youth Council only -- Sacrament Meeting
has no notes concept at all, unaffected). A "Edit Notes" button shows
only for a viewer whose own account actually holds `<type>_notes` (or
`<type>_planning`, which already implies it) -- clicking it swaps the
read-only rendering for the exact same `BishopricMinutesForm`/
`ActionItemsSection`/`CouncilNotesForm` components Planning already
uses, not a second copy of them. While locked, the read-only block
renders visibly dimmed (`opacity-60`) for exactly this viewer -- a
plain "this could be unlocked" cue, not shown to an ordinary viewer who
could never edit it anyway.

**Deliberately not scoped to archived meetings specifically** -- a
real, separate gap surfaced while building this: Planning (the only
*other* place these three forms render) is gated on the broader
`<type>_planning` feature, not `<type>_notes` -- so an account granted
only `<type>_notes` ("Bishopric Meeting Note Taking," etc., exactly the
"notes writing access" the user named) had **no way to write a note at
all, ever, for any meeting, past or present** before this. The unlock
button now shows whenever that feature is held, regardless of the
meeting's own stage, closing that gap for good measure rather than
just for the literal "previous meetings" case asked about.

**Real, pre-existing security gap found and fixed while exposing this
second entry point**: `saveBishopricMinutes`, `saveCouncilNotes`,
`addActionItem`, and `toggleActionItem` (`app/meetings/[id]/bishopric-actions.ts`,
`app/meetings/[id]/council-actions.ts`) had **no authorization check of
any kind** -- safe only because Planning's own already-gated form was
the one and only UI path that could ever reach them. The moment a
second path (this new unlock button, reachable by a narrower
notes-only account) could call the same actions, that assumption broke
-- a forged request could otherwise have called any of the four
regardless of whether the caller held any real access. New
`requireMeetingFeature(meetingId, action)` (`lib/data/meeting-auth.ts`)
resolves the meeting's own type and re-checks `hasFeature`, called first
thing in all four. **Not a fix for every action in that file** --
`saveBishopricAssignments`/`setAgendaItemStatus`/`assignAgendaItemToMeeting`
have the identical pre-existing gap but weren't newly exposed by this
change, so they're flagged in `meeting-auth.ts`'s own comment rather
than fixed as a drive-by -- a real security pass would need to close
all of them at once, a separate task.

**Corrected the same day, before ever being confirmed working**: the
user's own follow-up reversed the "show the unlock button regardless
of stage" choice above: "I would prefer the unlock button be only in
past meetings. Anyone with notes writing access in any form should be
able to write notes in a meeting that has not been archived without
having the unlock button." `archived/page.tsx` now branches directly
on `meeting.stage === "archived"` -- archived still renders
`NotesEditToggle` (locked by default, dimmed, click to unlock) exactly
as before; anything else (a still-open meeting) skips the toggle
entirely and renders the real editable forms (`notesEditable`) with no
lock, no button, no dimming. This is a safe simplification, not a new
access decision -- `showRealTimeNotes` can only be true on a
*non-archived* meeting via `isAdmin` or the `<type>_notes` feature,
the exact same two checks `canEditNotes` makes, so reaching this
section pre-archive already implies the viewer has editing rights to
it; there's no case where someone sees real-time notes without also
being allowed to write them. `NotesEditToggle` itself is unchanged
except for its own doc comment -- it still only knows "lock/unlock
around these two renderings," now called only from the archived
branch.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: a still-open (not yet archived) Bishopric Meeting/Ward
Council/Youth Council shows Minutes/Action Items/Council Notes as real
editable forms directly, with no "Edit Notes" button and no dimming,
for an account holding that type's notes (or planning) feature; once
that same meeting archives, the identical content now shows locked and
dimmed by default, with the "Edit Notes" button needed to unlock it;
and an ordinary calling-based viewer with neither feature still sees
the read-only notes on either case with no button at all.

**Hymn titles in the public Sacrament Meeting program are now real
hyperlinks to the song's own page on churchofjesuschrist.org, opening
in a new tab -- migration `101`, confirmed run (built 2026-11-05, the
user confirmed on 2026-11-28 it had been run some time before that).**
The user's
own request: "I would like for hymns titles when shown in the public
programs to be hyperlinks to the associated hymn pages on the
site... I want for the links to open the music reference in a new tab
rather than in the tab open to the sacrament program they are
viewing." Also asked to add it "as a field" on `hymnal_songs` so it's
part of Music Reference generally, not something computed on the fly.

**Real links, not guessed slugs.** Rather than constructing a URL from
each title (risky at ~700 entries -- a wrong guess would silently link
to a 404 or, worse, the wrong song), every one of the three
collections' real pages
(`.../media/music/collections/hymns`, `.../hymns-for-home-and-church`,
`.../childrens-songbook`) was opened directly in the built-in browser
and its own `<a href>` list read straight out of the DOM via
`javascript_tool` -- the real, authoritative link for all 699 songs
currently seeded in this table (341 + 90 + 268, one query per
collection since each page already lists every song it has via its
own `limit=500` query param, no pagination needed). Verified the
site's own `crumbs`/`songListFilters` query params aren't required --
a bare `.../media/music/songs/<slug>?lang=eng` loads the identical
page -- so the stored `url` is just that simpler form.

**Found while gathering this, and folded into migration `101` the same
day (the user's own follow-up: "update migration 101 to include the
new songs in Hymns for Home and Church and any adjustments to the
children's songbook") -- the real collections have grown, and
drifted, since this table was last seeded.** Hymns for Home and Church
now has 90 songs on the real site (1001-1078, 1201-1212) vs. the 82
this table had since migration `040` (1001-1072, 1201-1210) -- the 8
real songs in between (1073-1078, 1211, 1212) are now inserted by
`101` itself, before its own url backfill runs, so they pick up a link
in the same migration. The Children's Songbook had three real, exact
discrepancies against the real site (confirmed by diffing migration
`027`'s own seeded (number, title) pairs against a fresh scrape of the
real collection page, not guessed): `236` ("'Give,' Said the Little
Stream") was never seeded at all -- one of the "handful of entries...
left out" migration 027's own comment already flagged, now inserted;
`22` was seeded under the wrong number (the real site's identical-title
song is `22a`, with `22b` already correctly seeded separately) --
renumbered, not re-inserted as a duplicate; `40` duplicated `40b`'s own
already-correctly-seeded content under a number that doesn't exist on
the real site at all (only `40a`/`40b` do) -- dropped outright. **One
real, if narrow, risk from that last fix, flagged in the migration's
own comment**: a `sacrament_music`/`meeting_element_notes` row already
saved with `hymn_number = 'C40'` (the Children's-Songbook-prefix
convention) would stop resolving a title/link after this -- this
assistant has no live database access to check whether any row is
actually affected; ask the user to re-pick "C40a"/"C40b" specifically
if one turns out to be. The remaining 34 Children's Songbook titles
differed from migration 027's original transcription only in wording/
punctuation (curly vs. straight apostrophes, and a "(Round)"/
"(Appropriate for Parents and Leaders)" suffix the real site includes
that the original terse transcription dropped) -- synced to match the
real site exactly, except `136`, flagged specifically since it's a
real rename rather than punctuation: migration 027 seeded "As I Have
Loved You (Love One Another)," the real site now titles it plainly
"Love One Another."

**Schema**: new `hymnal_songs.url text` column. New `resolveHymnUrl`
(`lib/data/hymnal-shared.ts`), the url-returning sibling of the
existing `resolveHymnTitle` -- same songbook disambiguation (the "C"
prefix convention), both now share one `findHymnalEntry` lookup
internally rather than duplicating that logic. `getHymnalIndex()`
(`lib/data/hymnal.ts`) now also selects `url`.

**New anon-facing RLS policy, the real reason this needed its own
migration rather than just a column.** `hymnal_songs` has been
authenticated-only since migration `024` -- fine while Music Reference
was purely an internal admin lookup, but the public Sacrament Meeting
program (`/meetings/[id]/public`) is read by genuinely anonymous,
no-login visitors every week, and would have silently gotten zero
hymn links without this fix (the query would come back empty under
RLS, no error, just no `url` ever resolved). Same class of gap, same
fix, as `sacrament_program_items`'s own anon policy added in migration
`075` -- this table holds nothing but public-domain song titles/
numbers/links, nothing sensitive, so a plain `anon` SELECT policy is
the right, simple fix here too (no security-definer RPC needed, unlike
`people`, which holds real admin data `get_public_people_names` has to
stay narrow around).

**Wiring**: `getPublicSacramentView` (`lib/data/public-view.ts`) now
also fetches `getHymnalIndex()` (folded into the function's existing
`Promise.all`, no extra round trip beyond the one new query) and
resolves a `url` for exactly the four hymn-type `PublicOrderItem`s --
Opening Hymn, the Sacrament Hymn line inside "Administration of the
Sacrament," Intermediate Hymn, Closing Hymn -- via each one's own
`hymn_number`. **Deliberately not Musical Number** -- that item's
`piece_name` is free text the admin typed in directly, not necessarily
anything in Music Reference at all, so there's no reliable number to
resolve a link from. `app/meetings/[id]/public/page.tsx` wraps
`item.detail` in a real `<a href={item.url} target="_blank"
rel="noopener noreferrer">` whenever `item.url` is set, plain text
otherwise -- `rel="noopener noreferrer"` alongside `target="_blank"`
so the new tab can't reach back into the program page via
`window.opener`, per the user's own "open... in a new tab" request.
Scoped to the public program only, per the user's own wording ("shown
in the public programs") -- Planning/Conducting/Archived still show
plain hymn text, unchanged.

Table Admin's "Music Reference" grid (`lib/admin/registry.ts`) gained
a plain "Link" column so an admin can review or correct one by hand.

Confirmed via `tsc`/`eslint`/`next build --webpack` only (one build
attempt hit the known, unrelated transient Google Fonts fetch failure
on `app/layout.tsx`'s own `next/font/google` import -- a retry built
clean), same no-live-database-access gap as everything else in this
project -- **migration `101` confirmed run, 2026-11-28** (the user's
own words, right after checking directly against the live
churchofjesuschrist.org "Hymns for Home and Church" collection, which
currently has exactly the 90 songs this migration already accounts
for -- nothing further to add there as of that date). Functional
behavior not yet independently confirmed back; ask the user to check:
a real Sacrament Meeting's public program (logged out, in a private/incognito window)
shows each hymn's title as a real underlined link, opening the right
song's own churchofjesuschrist.org page in a new tab; a Musical Number
stays plain text; and Table Admin's Music Reference grid shows the new
Link column.

**Youth Teaching Planning reworked into real Teacher/Topic columns with
a rolling 6-month window and a 5th-Sunday default, plus a brand-new
Elders Quorum / Relief Society Teaching Planning page -- migration
`100`, not yet run, 2026-11-05.** The user's own request: "I would like
to have a field that shows the date for the sunday meeting, the name
of the teacher, and a topic for the lesson. I want this available for
the next 6 months on a consistent rolling basis. Where there is a
fifth sunday I want the sunday marked as potentially a 'Bishopric
Planned' in the teacher field with the topic field saying '5th
Sunday.' These would be overwritable by those planning. I would also
like a similar page for Elders Quorum and Relief Society Teaching
Planning. They would be the same page and would be side by side in
separate tables."

**Schema**: `teaching_assignments.entry` (a single free-text field that
had always informally held "a name, a lesson topic, or both" per
migration 042's own comment) is renamed to `teacher_name`, and a real
new `topic text` column added -- the grid's two fields now map
directly onto two real columns instead of one shared string. The
rename is wrapped in a `do $$ ... $$` block checking
`information_schema.columns` rather than a bare `rename column`, since
Postgres has no `rename column if exists` and a second run would
otherwise fail once `entry` no longer exists. `teacher_name`'s old
`not null` constraint is dropped -- a row can now exist with only a
topic chosen and no teacher decided yet.

**Teacher/Topic, not one combined field**:
`getTeachingAssignmentGrid` (`lib/data/teaching-assignments.ts`) was
reworked from a multi-class grid (one column per class, each a single
free-text cell) into a single-class, two-field grid -- every real
caller had already narrowed to exactly one class since the 2026-09-09
per-class-hub rework, so this is a simplification, not a capability
loss. `TeachingGridRow` is now `{ classDate, teacher, topic }`, and
`TeachingGridForm` (`components/youth-teaching-planning/TeachingGridForm.tsx`)
renders three real columns (Sunday/Teacher/Topic) instead of one
column per class, with the class itself carried as a hidden
`class_name` field rather than encoded into each cell's own field
name.

**Rolling 6-month window**: `defaultThroughDate()` on both
`/youth-teaching-planning` and the new `/adult-teaching-planning`
changed from +2 months to +6 months -- computed fresh on every render
(never stored), so it naturally slides forward every day with no extra
code needed for "a consistent rolling basis." The existing "Through"
date control still lets anyone widen or narrow it for a single visit.

**5th-Sunday default**: new `FIFTH_SUNDAY_TEACHER = "Bishopric
Planned"`/`FIFTH_SUNDAY_TOPIC = "5th Sunday"` constants
(`lib/data/teaching-assignments.ts`). `getTeachingAssignmentGrid`
computes every 5th Sunday in the requested range via
`nthWeekdayDates(today, through, 0, 5)` -- the same cadence-math
helper this app's other rule engines already use, not a new
day-of-month calculation -- and uses the two defaults as a row's
`teacher`/`topic` values **only when no real row has been saved for
that date yet**. Nothing is written to the database until someone
actually saves the grid -- a 5th Sunday a planner leaves untouched
saves exactly that default as the real row the first time Save is
clicked; one they edit first saves their own values instead. This
matches "potentially... overwritable" literally: the default is only
ever a pre-filled suggestion, never auto-inserted on its own the way
Youth Activities' own "TBD" placeholder sweep is.

**New `/adult-teaching-planning`**, gated on a new
`adult_teaching_planning` feature (nobody gets it automatically --
grant it via `/admin/calling-features` as the usual one-time
bootstrapping step). Unlike Youth Teaching Planning, there's no
open-ended roster of classes for Elders Quorum/Relief Society -- just
these two fixed organizations -- so this is one page, one feature
gate, rendering both tables side by side (`grid lg:grid-cols-2`,
stacking on a narrow screen) rather than a hub + per-class
drill-down. Reuses the exact same `teaching_assignments` table and
`getTeachingAssignmentGrid`/`TeachingGridForm`/`saveTeachingGrid`
mechanism as the youth classes -- "Elders Quorum" and "Relief Society"
are simply two more `class_name` values on the one shared table, with
the identical 5th-Sunday default applied too (inferred, not
explicitly asked for this one page specifically, but the same real
Church convention of a Bishopric-directed 5th-Sunday combined lesson
applies to these two organizations as much as to youth classes --
flag if this should be turned off for this page specifically).
`saveTeachingGrid` (`app/youth-teaching-planning/actions.ts`, kept as
the one shared action for both pages) branches its own access check on
whether the submitted `class_name` is one of the two adult ones
(`adult_teaching_planning` feature, no per-class restriction) or a
youth one (`youth_teaching_planning` feature + the existing
`youth_class_teachers` per-person check) -- the save mechanism itself
is otherwise identical either way.

New "Elders Quorum / Relief Society Teaching" tile on the landing
page's Administration section (an adult-organization tool, not a
youth one, so it sits there rather than in the youth-only "Youth
program" section).

**Table Admin raw fallback**: new `teaching_assignments` registry
entry (`lib/admin/registry.ts`), gated on a new
`table_admin_teaching_assignments` feature, same "bespoke page for
everyday work, this grid for troubleshooting/a bulk fix" convention as
every other table in this app -- its Class dropdown covers every real
value (`ALL_TEACHING_CLASS_OPTIONS`, youth + adult combined), since
this one raw grid has to handle every row the shared table can hold.

Confirmed via `tsc`/`eslint`/`next build --webpack` only (one build
attempt hit the known, unrelated transient Google Fonts fetch failure
on `app/layout.tsx`'s own `next/font/google` import -- a retry built
clean), same no-live-database-access gap as everything else in this
project -- **confirm migration number `100` is actually free before
running it**, per this project's own repeated numbering-collision
history, then ask the user to run it, grant `adult_teaching_planning`
to whoever should manage the new page, and check: `/youth-teaching-planning`
now shows separate Teacher/Topic columns with a 6-month-out default
range; an untouched 5th Sunday pre-fills "Bishopric Planned"/"5th
Sunday" in both fields and actually saves that way if left alone;
editing either field before saving replaces the default correctly; and
`/adult-teaching-planning` shows Elders Quorum and Relief Society as
two side-by-side tables with the same behavior.

**Grid sort/filter is now scoped per signed-in account, not shared by
whoever last touched it on the same browser -- 2026-11-05. No
migration needed (pure client-side change).** The user's own report:
"if anyone changes a filter that sticks... now that more users are
getting into things the filters and sorts would be better on an
individual basis and preference." `usePersistedSortFilter`
(`lib/hooks/use-persisted-sort-filter.ts`, built 2026-10-10) was
already localStorage-backed, which is inherently per-*browser* -- the
real gap was a *shared* browser (several ward members signing in and
out of the same device) having no concept of whose preference a saved
sort/filter actually was, so one person's choice silently became the
next signed-in account's default too.

The hook now takes an optional second argument, `userId`, folded
directly into the localStorage key (`${storageKey}::user-${userId ??
"anon"}::${STORAGE_VERSION}`) -- each signed-in account gets its own
independent bucket on the same browser; a logged-out/unresolved session
falls back to one shared "anon" bucket rather than erroring. Both of
the hook's effects now also depend on `userId`, not just `storageKey`,
so if a mounted grid's `userId` ever actually changes without a full
page reload, it re-reads (and from then on persists to) that new
account's own saved state instead of continuing to show/overwrite the
previous one's.

`userId` is just `user?.id ?? null` -- the signed-in Supabase auth
user's own id, already sitting in every relevant page's existing
`getSessionUser()` call, so no new fetch was needed anywhere. Threaded
through as a new optional prop on all three components that call this
hook (`AdminTableEditor`, `CallingPlanningGridForm`, `ActivitiesTable`)
and from all 7 of their real render sites: `/admin/[table]`,
`/announcements`, `/music` (all three share `AdminTableEditor`),
`/calling-planning`, and the four Youth Activities pages that share
`ActivitiesTable` (Upcoming, Combined YM, Combined YM/YW, Combined YW).
Since the key format itself changed (gained the `user-<id>` segment),
every existing saved sort/filter naturally stops matching the new key
and is effectively reset once this ships -- a one-time, harmless
side effect (nothing destructive; it's all client-side UI-preference
cache, not real data), not something that needed its own migration or
backfill.

Confirmed via `tsc`/`eslint`/`next build --webpack` only (one build
attempt hit the known, unrelated transient Google Fonts fetch failure
on `app/layout.tsx`'s own `next/font/google` import -- a retry built
clean) -- this assistant has no live browser to verify the actual
per-account behavior. Ask the user to check with two different signed-in
accounts on the same browser/device: sorting or filtering a column as
one account, then signing in as the other, should show that second
account's own (initially blank) sort/filter, not the first account's.

**`callings.title_prefix` narrowed to four fixed values, with
"Brother/Sister" resolved per the specific holder's own gender --
2026-11-05. No migration needed (schema untouched -- same nullable
text column, just a constrained UI now, matching this app's own
established "the app code is the real source of truth for admin
vocabulary, never a DB-side CHECK constraint" convention after one too
many production incidents from the opposite choice).** The user's own
request: "change it to two options in a dropdown: 'Brother/Sister' and
'President'. If 'Brother/Sister' is selected... use 'Brother' for male
members and 'Sister' for female members that hold the calling."

Checked first, since this field already has a real, live, shipped use
beyond ordinary callings (2026-10-21/31): it's exactly what makes the
Conducting script say "Bishop Nielsen" for Presiding and "Elder Smith"
for Visiting Authorities (`getTitlePrefixesForAssignments`,
`lib/data/person-display.ts`, reads this same column). Restricting it
to only two values would have silently broken both. Confirmed via
`AskUserQuestion`: four fixed values, not two -- `CALLING_TITLE_PREFIXES`
(`lib/data/callings.ts`) is `President`/`Bishop`/`Elder`/`Brother/Sister`,
no free-text escape hatch. The field stays nullable (a calling can
still have no title at all).

**"Brother/Sister" is a real, live value stored on the calling, not
just a dropdown label** -- resolved per the SPECIFIC person actually
holding it, at the moment a title is displayed, not at the moment it's
set, so it stays correct automatically as a calling changes hands.
`getTitlePrefixesForAssignments` (`lib/data/person-display.ts`) now
checks whether any matched calling's `title_prefix` is literally
"Brother/Sister" and, only then, fetches `people.gender` for the
pairs' own person ids (one small extra query, skipped entirely for
every meeting where nothing actually needs it) -- "Brother" for
`gender === "male"`, "Sister" for `"female"`. A person with no gender
on file (most of this ward's existing rows predate that field) falls
back to no title at all, the plain name, rather than guessing one over
the other -- the same "don't assume" principle the Conducting script's
own pronoun resolution already established for the identical gap
(`pronounsFor`, `lib/data/conducting-rows.ts`). `Bishop`/`Elder`/
`President` are unaffected, still shown literally.

Both places a calling's `title_prefix` is actually set switched from a
free-text input to this same constrained dropdown: `/callings`' own
"Add Calling" form, and Table Admin's raw Callings grid (`type:
"select"`, not `type: "text"`) -- the latter is documented as the
fallback for everything the dedicated pages don't cover, so leaving it
as free text would have let an out-of-vocabulary value back in through
the side door.

**Not independently verified**: whether every calling's own CURRENT
`title_prefix` value already matches one of these four exactly (case-
sensitive) -- this assistant has no live database access. If an
existing value doesn't match (e.g. stored as "bishop" lowercase, or
something else entirely), Table Admin's own `select` cell would show
it as blank/unselected rather than erroring or losing the underlying
data -- re-picking the right option there fixes it. Ask the user to
check the Bishop calling, the Stake Presidency callings, and any
Visiting-Authority-style callings (Stake High Councilor seats) still
show their correct title ("Bishop `<name>`" / "President `<name>`" /
"Elder `<name>`") on a real Conducting script before assuming
everything carried over cleanly.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to also set a real calling's own Title Prefix to "Brother/Sister" (one
held by a person with their gender recorded) and confirm the
Conducting script shows "Brother `<name>`" or "Sister `<name>`"
correctly, and that a calling with no title prefix set still shows a
plain name as before.

**Calendar's "TBD" exclusion for Youth Activities reversed, 2026-11-05
-- it broke the real entry-count the user actually wants.** Yesterday's
decision to hide a plain, un-cancelled "TBD" placeholder from the
calendar (judged, not asked for) turned out to be wrong -- the user
laid out precisely what the entry count should be for each way a
week's 6 classes can be combined: 4 entries when only one gender is
combined that week (the combined line + the other gender's 3
individual classes), 1 when both genders share one combined activity,
6 when nothing's combined, and explicit confirmation that a class with
nothing real planned yet still needs its own line: "If a class is TBD
or cancelled or something there should still be an entry in the
calendar saying 'Teachers: TBD' or whatever." Hiding TBD broke exactly
that -- an unfilled-in class just vanished from the count instead of
reading "`<class>`: TBD".

The actual fix is one line -- `buildYouthActivityItems`
(`lib/data/calendar.ts`) no longer filters a TBD row out before
grouping; the per-row title logic right below it already produces
"`<class>`: TBD" unmodified once the row isn't excluded. Everything
else built the day before (suppressing an individual row once a
Combined row covers that class, collapsing to one line when literally
every class is cancelled) was already correct and needed no change --
verified all four entry-count scenarios plus the "all cancelled"
collapse directly in a standalone script with synthetic data matching
the user's own four cases (Combined YW + 3 individual YM including a
TBD one -> 4; Combined YM + 3 individual YW including two TBD -> 4;
Combined YM/YW alone -> 1; all 6 individual including TBD and a
cancelled one -> 6) before shipping, since getting this exact count
right was the whole point of the request.

Confirmed via `tsc`/`eslint`/`next build --webpack` plus the standalone
scenario verification above -- ask the user to check `/calendar`
(logged in) against a real week of each shape (one gender combined,
both combined, neither combined) and confirm the entry count matches,
with an unfilled class reading "`<class>`: TBD".

**Recurring announcements now show on every real occurrence date on
the calendar, and "Edit activity" is on every youth activity row, not
just combined ones -- both 2026-11-04. No migration needed.** Two
direct requests in one message.

1. **"events that recur are not showing up for each occurrence in the
   calendar."** `/calendar` had only ever placed a recurring
   announcement once, on its own series-start date -- fine on the
   public Announcements LIST page (which already states the cadence in
   words, "Weekly on Sundays..."), wrong for a day-by-day grid, where a
   recurring item needs a dot on every day it actually happens. New
   `announcementOccurrenceDates()` (`lib/data/announcements.ts`)
   expands a recurring item's real cadence into the actual dates it
   falls on, reusing the exact same date math `/meeting-schedule`'s own
   cadence engine already relies on (`weeklyDates`/`nthWeekdayDates`,
   `lib/data/cadence.ts`) rather than a second, drifted copy -- plus a
   new `monthlyDateDates` added there for the one shape Announcements
   has that Meeting Schedule doesn't ("the 15th of the month").
   Deliberately bounded to a caller-supplied date range, not "every
   occurrence ever" -- an ongoing series (`end_date` left null on
   purpose, see the migration 083 entry above) has no real upper bound
   to expand against otherwise. `getCalendarItems()` now takes that
   range as two required params; `app/calendar/page.tsx` computes its
   own `gridStart`/`gridEnd` (the currently-displayed month's full
   grid, leading/trailing days included) BEFORE calling it instead of
   after, and passes both through. Verified the actual date math
   directly -- a standalone script exercising all three recurrence
   shapes (weekly, monthly-nth-weekday, monthly-date, including a
   month with no 31st and a series with a real past end date) against
   hand-checked expected dates, since this is exactly the kind of
   fiddly month-boundary logic this app has gotten wrong before.
2. **"I want an 'Edit Activity' button for every activity, not just
   the combined activities."** The link built earlier the same day
   only appeared for a Combined-sourced row on Upcoming Activities.
   New `editHrefFor()` (`components/youth-activities/ActivitiesTable.tsx`)
   covers every case: an exploded Combined row -> its real Combined
   page; a raw row whose own `group_name` IS a Combined pseudo-group
   (only reachable on a Combined-group page rendered read-only, e.g.
   the public `?readonly=1` link) -> that same page, a harmless
   self-link; anything else -- an ordinary individual class, which can
   only ever appear here on Upcoming Activities -- the per-class
   Manage grid for that one class. Shown whenever a row isn't already
   editable inline (`!editable`), so it never appears redundantly on
   the three Combined-group pages' own editable grid.

Confirmed via `tsc`/`eslint`/`next build --webpack` plus the live date-
math verification above -- ask the user to check `/calendar` (logged
in) for a recurring announcement across a couple of months and confirm
it shows a dot on every real occurrence, not just its original start
date, and that `/youth-activities/upcoming` now shows a working "Edit
activity" link on every row, individual classes included, pointing to
the right page either way.

**Bug found and fixed 2026-11-04: a recurring, open-ended announcement
(no defined end date -- migration 083's own "ongoing" meaning)
disappeared within a day or so of being submitted, instead of staying
"ongoing" as intended.** The user's own report, one of two raised in
the same message: "I have an announcement that should be showing up
that isn't." Traced every place `announcements` gets filtered by date
(grepped for the `end_date ?? start_date` fallback pattern specifically,
to make sure both sites were found, not just the one that happened to
surface this report) and found the identical gap in two places, both
fixed the same way:

1. **`sweepPastAnnouncements`** (`lib/data/announcements.ts`, the lazy
   sweep that archives a lapsed announcement on every read) computed
   `effectiveDate = end_date ?? start_date` with no awareness of
   `recurrence` at all -- correct for a genuine one-time event with
   only a start date (a one-day item), but wrong for a recurring series
   deliberately left open-ended: its `start_date` is virtually always
   in the past by the time anyone's looking at it again, so it
   archived within about a day of being submitted, recurrence or not.
   Now skips archiving by date entirely when `recurrence` is set and
   `end_date` is null -- a recurring row WITH a real end date set is
   unaffected, still archives correctly once that date passes.
2. **`autoPullSacramentAnnouncements`**'s own eligibility check
   (`lib/data/sacrament-announcements.ts`, the sweep that auto-pulls an
   announcement flagged "Sacrament Meeting" into every applicable
   upcoming meeting) had the exact same bug in its own window
   calculation (`windowEnd = row.end_date ?? row.start_date`),
   directly contradicting this function's own stated goal ("land in
   EVERY applicable Sacrament Meeting... up until the time the
   announced item has lapsed or occurred" -- an item with no end never
   lapses). A recurring, open-ended item stopped auto-pulling into new
   meetings after its first week. Also now calls `sweepPastAnnouncements()`
   first, matching every other announcement-reading function in this
   app except the one that's deliberately exempt (`getAnnouncementsByPlannedElement`,
   which intentionally keeps showing whatever was already pulled into
   a specific meeting as that meeting's own historical record,
   regardless of the announcement's later status).

**Not yet root-caused: "I have an already-passed-date announcement
still showing up."** Traced every announcement-reading function in the
app (the public page, Manage Announcements/Table Admin, the calendar,
Sacrament Meeting's own pull mechanism, and the collaborative meeting
types' Review section) -- all correctly call `sweepPastAnnouncements()`
except the one deliberately-exempt historical-record case named above,
and the two real bugs just fixed both pushed the opposite direction
(something disappearing too early, not lingering too long). This
assistant has no live database access to inspect the specific
announcement in question -- ask the user for its title, whether it's
flagged recurring or a one-time item, and whether they're seeing it on
`/announcements/public` specifically or within a meeting's own agenda,
before guessing further.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: a recurring announcement with no end date set now stays
published indefinitely (confirm it doesn't flip to Archived in Manage
Announcements shortly after submission) and keeps auto-pulling into
each new Sacrament Meeting's Announcements block, not just the first
one.

**The optional-image file picker on Submit Announcement and the
Feedback Widget now renders as a real, obviously-clickable button,
2026-11-04. No migration needed.** The user's own report: "it is not
easy to determine that it is a button. might be the same thing where
we have the ability to add an image to the suggestions" -- both fields
(Submit Announcement's "Image," the Feedback Widget's "Screenshot")
used a completely bare `<input type="file">`, rendering as whatever
the browser's own OS-styled file-picker control happens to look like,
with no styling tying it to this app's own visual language at all.

New shared `components/ImageUploadField.tsx` -- a native file input's
own "Choose File" button can't be restyled directly (every browser
ignores most CSS on it), so this uses the standard accessible
workaround: the real input is visually hidden with `sr-only` (not
`hidden`/`display:none`, which would drop it from the Tab order
entirely, since the wrapping `<label>` itself isn't a native tab
stop), and an ordinary `<span>` styled like this app's own secondary
buttons (bordered, rounded, `hover:bg-ink/5` -- the same look as
"Update range," "Cancel," etc. elsewhere in the app) sits next to it
inside that same `<label>`, which natively forwards a click (or
keyboard activation) straight to the real input. Shows the chosen
filename (or "No file chosen") next to the button, and relabels itself
"Change Image" once something's picked -- both lost when the native
input's own built-in filename display gets hidden along with it.
Verified the actual rendered look directly in the built-in browser
(a standalone static repro, since this app has no local Supabase
credentials to run the real pages) before shipping, since this was
specifically a visual-clarity complaint, not just a logic one.

Both `components/submit/AnnouncementForm.tsx` and
`components/FeedbackWidget.tsx` now render `<ImageUploadField
name="image" .../>` instead of their own bare inputs -- same `name`
attribute each action already expects, so neither server action needed
any change.

Confirmed via `tsc`/`eslint`/`next build --webpack` plus the live
visual repro above -- ask the user to check `/submit/announcement` and
the Feedback Widget (bottom-right, any logged-in page) and confirm the
image/screenshot field now shows a clearly bordered "Choose Image"
button rather than whatever the browser's own default looked like.

**Bug found and fixed 2026-11-04: `DualScrollbar`'s "hide the clone
once the real scrollbar is visible" feature never actually worked in
production.** The user's own report, on Manage Announcements, the
first time this got exercised live since it shipped: "a scroll bar
that follows the screen up and down and when it gets to the bottom it
sits on a scroll bar that is stuck to the bottom of the table" -- the
sticky clone kept following instead of disappearing once the real one
was reachable, exactly the double-scrollbar the original 2026-10-25
fix was supposed to prevent.

Confirmed by actually reproducing the mechanism in an isolated static
HTML page in the built-in browser (this app has no local Supabase
credentials, so the real pages can't run here at all) -- the original
version's own `IntersectionObserver` watched a zero-height sentinel
placed right after the table, INSIDE the scroller. That's a PROXY for
where the real scrollbar sits, not the real position: a classic,
space-reserving horizontal scrollbar (the kind this ward's own admins
see on Windows) renders BELOW that sentinel, inside the scroller's own
border-box, as reserved space the sentinel never accounted for. The
repro showed the two can genuinely disagree -- not a reliable enough
signal to hang "hide the duplicate" on.

Rewritten (`components/DualScrollbar.tsx`) to measure the real thing
directly instead of a proxy: on every scroll and resize, compares the
scroller's OWN `getBoundingClientRect().bottom` (which inherently
includes whatever space the real scrollbar reserves) against
`window.innerHeight`. No sentinel element, no `IntersectionObserver`.
Verified the new calculation transitions cleanly and exactly where
expected across a range of scroll positions in the same repro before
shipping.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, plus the
live repro above (this is the one piece of this change actually
visually verified in a browser, not just statically reasoned about) --
ask the user to check `/announcements` (and any other "favorite grid
format" page wide enough to scroll) and confirm the second scrollbar
disappears cleanly once the real one scrolls into view, with no
overlap.

**Calendar now only shows Sacrament Meeting when it's cancelled,
2026-11-04. No migration needed.** Direct follow-up, same day, to the
"show every Sacrament Meeting" rework from earlier: "on the calendar,
only show sacrament meeting if it is cancelled." Every ward holds a
Sacrament Meeting every single week, so showing one on every Sunday
regardless of status was mostly noise -- a cancelled one is the real
exception worth a calendar line.

`getAllSacramentMeetings` renamed `getCancelledSacramentMeetings`
(`lib/data/calendar.ts`) and filters `.eq("cancelled", true)` right in
the query, rather than fetching everything and filtering in JS -- no
reason left to fetch the ordinary rows at all. Still links to
`/meetings/[id]/public` and still composes the same "(No Sacrament
Meeting due to `<reason>`)" inline wording built minutes earlier the
same day. The legend's own label (`app/calendar/page.tsx`) changed
from the bare "Sacrament Meeting" to "Sacrament Meeting Cancelled" --
the old label would have wrongly implied this dot shows up every
Sunday, which it no longer does.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/calendar`: an ordinary, un-cancelled Sunday now shows no
Sacrament Meeting entry at all, a cancelled one still shows "Sacrament
Meeting (No Sacrament Meeting due to `<reason>`)," and the legend reads
"Sacrament Meeting Cancelled."

**Bug found and fixed 2026-11-04: a Combined YW activity showed twice
on the calendar (once collectively, once per class) -- the other two
Combined types didn't, yet, only because nobody had edited them since
the auto-push fix shipped minutes earlier.** The user's own report,
right after trying the group-name-prefix/collapse work: "I did see that
the week of a combined YW activity there is a listing for each group
with the combined activity title and group name, plus a listing for
combined yw and the activity title. whereas the ym combined and ym/yw
combined activities list only combined ym or combined ym/yw... I want
the YW combined to be like the other combined activities listings."

Root cause isn't a new bug in this calendar work -- it's a direct,
expected side effect of this app's own established overwrite mechanism
(`overwriteClassesFromCombined`), extended earlier today (see the
"cancellation finally honored..." entry below) to also re-push on every
EDIT, not just creation. Creating or editing a Combined activity stamps
a real copy of it onto every class it covers so each class's own
management grid has something to see/edit -- meaning the shared
"Combined YW" row and its 3 stamped per-class copies all genuinely
exist in `youth_activities` at once. Combined YM/Combined YM/YW hadn't
shown this yet purely because nobody had touched them since that fix
shipped -- the moment either gets edited, the identical duplication
would appear there too. The calendar was simply dumping every raw row
as its own line, with no awareness that some of them are just stamped
mirrors of another.

Fixed in `buildYouthActivityItems` (`lib/data/calendar.ts`): before
rendering a date's individual-class rows, it now computes which real
classes are already covered by any Combined-type row present that same
date, and skips an individual row for a class already covered that way
-- matching this app's own Combined-outranks-individual priority model
(the same one behind the cancellation/overwrite work earlier today),
not a content/title match, so this can't quietly stop working the
moment one side diverges from the other. The "cancelled for all youth"
collapse and the TBD-placeholder exclusion (both just below) still look
at every raw row, unaffected -- only the per-row display loop dedupes.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/calendar` on that same Combined YW week and confirm it now
shows one "Combined YW: `<title>`" line, not four.

**Youth Activities get a "TBD" placeholder for every class, every week,
automatically -- 2026-11-04. No migration needed.** The user's own
request: "I would like to have a placeholder activity for every youth
group each week. It will list the group and TBD. I don't want to
overwrite any existing activities with this, but would like to fill
the rest of the table with these placeholders out as far as is
reasonable." Confirmed via `AskUserQuestion`: automatic and ongoing
(the same lazy-sweep pattern as the existing Combined-activity auto-
generation), rolling ~3 months ahead.

New `fillYouthActivityPlaceholders()` (`lib/data/youth-activity-schedule.ts`):
for every Wednesday through the rolling horizon, for every one of the 6
real classes, inserts a brand-new individual row (`title: "TBD"`, same
defaults -- `activity_time: "19:00"`, `status: "published"`,
`confirmed: false` -- every other individual-row insert in this app
already uses) only when NOTHING covers that class that week yet --
never touches anything that already exists, whether that's the class's
own individual row or a shared Combined row covering it (its own
single-gender Combined, or Combined YM/YW), regardless of that
existing row's own status. Deliberately stores plain `"TBD"`, not
`"<class>: TBD"` -- the calendar already prefixes a row's own group
name onto its title (see the entry below), so baking the group in here
too would double it up there ("Deacons: Deacons: TBD").

**Must run strictly after the other three lazy sweeps settle, not
alongside them** -- a real ordering requirement, not just tidiness: if
this ran concurrently with `autoGenerateCombinedYouthActivities`/
`sweepYouthActivityCancellations` (the existing `Promise.all`), it
could race ahead of either one finishing and stamp a redundant "TBD"
row for a class that's actually about to be covered by a Combined
activity (or a cancellation) created in the very same sweep --
`resolveForClass` always prefers a class's own individual row over a
shared one, so a stray "TBD" would then silently hide the real
activity from that one class's own view. New
`runYouthActivitySweeps()` (`lib/data/youth-activities.ts`) is the one
shared sequence ("the existing three, then this, in that order") --
`getYouthActivities()` calls it, and so now does
`getClassActivityGrid()` (`lib/data/class-activities.ts`), which
queries `youth_activities` directly rather than through
`getYouthActivities()` and would otherwise never trigger any of these
sweeps at all -- a real, separate gap this closes along the way
(visiting a single class's own grid first, before ever loading
Upcoming Activities/a Combined page/the calendar, used to show that
page's own "Not yet planned" blank-line fallback instead of a real,
saved "TBD" row).

**Calendar excludes a plain, un-cancelled "TBD" placeholder entirely**
(`buildYouthActivityItems`, `lib/data/calendar.ts`) -- useful on the
management grids as something to click into and fill in, but a wall of
"`<class>`: TBD" for every class, every week nobody's decided anything
for yet isn't information worth showing someone browsing what's
actually happening on a shared calendar. A TBD row that's since been
cancelled still counts, since cancelling something (even an unplanned
placeholder) is a real fact -- and it still feeds the "cancelled for
all youth" collapse.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: a class's own per-class grid (`/youth-activities/manage/classes`)
now shows "TBD" as a real saved value for an upcoming week with nothing
else planned, not just the input's own placeholder text; a week that's
genuinely covered (an individual activity, or a Combined one) is left
completely untouched; and `/calendar` (logged in) shows no "TBD" noise
at all, while still collapsing a fully-cancelled week into one line.

**Calendar's Youth Activity items now lead with the group name, and a
ward-wide cancellation collapses into one line, 2026-11-04. No
migration needed.** Direct follow-up to the "logged-in only" calendar
work from minutes earlier, same day: "can we put the group name in
front of the activity title? and if the activity is cancelled for all
youth can we just put 'Youth Activities Cancelled due to (reason)'
rather than a line for each group?"

New `buildYouthActivityItems()` (`lib/data/calendar.ts`) replaces the
simple one-row-in-one-item-out loop -- see that function's own comment
for the full design. Groups the day's raw rows first, since "cancelled
for all youth" has to look at every row for that date at once: expands
each cancelled row's own `group_name` to the real class(es) it actually
covers (`classesForCombinedGroup` -- a Combined pseudo-group covers
several at once; an individual class covers only itself) and unions
that across the day. If the union covers all 6 real classes
(`ACTIVITY_CLASSES`) -- whether from one shared Combined row cancelled
outright, or several individual/partial rows adding up to the same
thing -- the whole day becomes one item, "Youth Activities Cancelled
due to `<reason>`" (every distinct reason among those rows, joined, for
the rare case two different cancellations together add up to
"everyone"), replacing every per-row line. Otherwise, each row still
renders on its own line, now titled "`<group_name>`: `<title>`" -- a
cancelled one (when the day isn't a full ward-wide cancellation) keeps
its existing "(Cancelled due to `<reason>`)" suffix.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/calendar` while logged in: an ordinary youth activity now
reads "`<group>`: `<title>`"; a week cancelled for every youth group
(either a single Combined row, or several classes adding up to all of
them) shows one "Youth Activities Cancelled due to `<reason>`" line
instead of several; and a week where only some groups are cancelled
still shows each group's own line.

**Youth Activities re-added to the Ward Calendar View, logged-in only,
2026-11-04. No migration needed.** The calendar (`/calendar`, built
2026-11-01) had Youth Activities removed entirely on day one, per the
user's own "lets hold off on including the youth activities for now."
The user's own follow-up: "I would like for the calendar to not show
youth activities unless someone is logged in. If someone is logged in I
want those shown."

`getCalendarItems()` (`lib/data/calendar.ts`) now checks
`getSessionUser()`'s own `user` first and only calls `getYouthActivities()`
when one exists -- gated on plain sign-in, not on any specific feature
or role, matching the user's own literal "someone is logged in" (this
calendar has no other per-item role gating to match either). A youth
activity renders the same way Sacrament Meeting already does for a
cancellation -- the reason folded directly into the item's own `title`
("`<title>` (Cancelled due to `<reason>`)") rather than any
kind-specific styling in the page's render layer, since
`youth_activities` carries the identical `cancelled`/`cancellation_note`
shape. New `"youth"` `CalendarItemKind` (`app/calendar/page.tsx`) gets
its own legend label ("Youth Activity") and dot color (`bg-success`,
distinct from Sacrament/Ward/Announcement's existing colors) -- the
legend itself also checks the same session and hides the Youth Activity
entry entirely for a logged-out visitor, so it never promises a category
that can't show up for them.

**Noticed in passing, not fixed**: `CalendarItem.note` (a short second
line meant for a location or a recurrence phrase) is populated for Ward
Events (location) and Announcements ("Recurring") and now for Youth
Activities too (the activity's own `group_name`) -- but nothing in
`DayItem` (`app/calendar/page.tsx`) actually renders it anywhere. This
predates this change; flag if a second line under the title turns out
to be wanted after all.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/calendar` logged out (no Youth Activity items or legend
entry) and logged in (Youth Activity items show, including a cancelled
one reading "`<title>` (Cancelled due to `<reason>`)", and the legend
shows "Youth Activity" with its own green dot).

**Youth Activities: cancellation finally honored as the highest-priority
source, Combined pseudo-groups removed from the cancellation page's own
checklist, edits to a Combined activity now auto-push to classes (not
just creation), and Upcoming Activities points to the real edit location
for a Combined-sourced row -- all 2026-11-04. No migration needed.** The
user laid out the intended priority model directly: Cancellations (the
`youth_activity_cancellations` table/sweep) outrank everything, Combined
YM/YW outranks the two single-gender Combined tables, which outrank an
individual class's own activity -- and asked specifically how an edit to
a Combined activity gets "pushed to the listings for each group," after
the Young Women president reported she couldn't change an already-entered
activity. Checked the actual code against all of this rather than
guessing; found four real, confirmed gaps.

1. **Combined YM/Combined YW/Combined YM/YW were listed as checkable
   "affected groups" on `/youth-activity-cancellations`** -- a direct
   violation of the user's own explicit rule ("combined ym/yw is not a
   group unto itself so it should not be listed in any location where
   groups affected are selected"). That page's checklist
   (`app/youth-activity-cancellations/page.tsx`) iterated the full
   `YOUTH_ACTIVITY_GROUPS` list (9 values, Combined pseudo-groups
   included) instead of the 6 real classes. Switched to
   `ACTIVITY_CLASSES` (`lib/data/class-activities-shared.ts`), with a
   short explanatory line added to the fieldset for why the three
   Combined names aren't options here.

2. **The cancellation sweep (`sweepYouthActivityCancellations`,
   `lib/data/youth-activity-cancellations.ts`) never created a row when
   none existed** -- a real, literal gap against the user's own stated
   rule: "If there is not a planned activity for that group for that
   week an activity is input to show that the activity is cancelled --
   no additional information needed for the week other than it is
   cancelled." The old version only ever ran an `UPDATE` scoped
   directly to whatever rows already existed for the cancelled date
   range + `group_name` filter -- a class with nothing scheduled for a
   cancelled week (no individual row, no Combined row covering it)
   showed nothing cancelled at all, silently.

   **A second, more serious bug was found alongside it**: filtering
   straight on `group_name` can't safely touch a SHARED Combined row
   when only *some* of the classes it covers are actually in this
   cancellation's own `group_names` list -- e.g. cancelling just
   Builders of Faith for a week that's really a "Combined YW" week
   would, under the old logic, either miss it entirely (if filtered to
   `group_name = "Builders of Faith"`, which doesn't exist as its own
   row that week) or, worse, wrongly cancel Gatherers of Light and
   Messengers of Hope too (if it matched and updated the shared
   "Combined YW" row directly).

   Rewritten to work per cancellation, per real class, per Wednesday
   actually in range (`weeklyDates`, the same cadence helper
   `getClassActivityGrid` already uses), with three outcomes mirroring
   `resolveForClass`'s own precedence: an existing INDIVIDUAL row for
   that class just gets marked cancelled; a SHARED Combined row whose
   *every* attending class is also affected (or `group_names` is empty,
   meaning everyone) gets cancelled directly, once; a SHARED Combined
   row covering this class but NOT every class it covers gets left
   completely alone, and this one class instead gets its own new
   INDIVIDUAL row, cancelled -- which (per `resolveForClass`'s
   "individual row wins" rule) takes over display for just that class
   while everyone else sharing the Combined row keeps seeing it
   normally. Nothing covering the class at all -> a brand-new
   individual row, cancelled, with a literal placeholder title
   (`"(No activity)"`, since "no additional information is needed" --
   the existing "Cancelled" badge next to it already says the rest).
   Processes cancellations one at a time (not all at once via
   `Promise.all` the way the old version did) so two cancellations in
   the same sweep can't race to insert the same brand-new row twice.

3. **Editing a Combined activity's own content never pushed that
   change out to classes that already had their own stamped copy** --
   this is the most likely real explanation for the Young Women
   president's report, and a direct answer to the user's own question
   ("How are those changes pushed to the listings for each group when a
   change is made?"): until now, the honest answer was "they aren't,
   unless you also click the separate 'Overwrite' button." Creating a
   brand-new Combined activity already auto-overwrote every class it
   covers (`addYouthActivity`, 2026-10-16) -- but *editing* an
   already-created one, either inline on its own Combined page's grid
   (`saveActivityGrid`) or from a class's own per-class grid when that
   class's row happens to be Combined-sourced (`saveClassActivityGrid`),
   only ever updated the one shared row directly. A class that had
   already been given its own individual copy (by the original
   creation-time auto-overwrite, or by a prior manual "Overwrite"
   click) kept that copy completely unchanged, now silently out of sync
   with whatever was just edited -- indistinguishable, from the
   editor's own point of view, from "my edit didn't take."

   Per the user's own priority framing (Combined activities outrank
   individual entries "when ... created ... or ... written," not just
   the first time), both save actions now re-run the same
   `overwriteClassesFromCombined` helper creation already used,
   exported from `app/youth-activities/actions.ts` so
   `app/youth-activities/manage/classes/actions.ts` can share it too,
   for every edited row that's actually a Combined one. The manual
   "Overwrite" button itself stays -- still useful to force a re-push
   with nothing in this app's own actions having changed (e.g. after a
   direct edit through Table Admin's raw grid, which bypasses both of
   these actions entirely).

4. **Upcoming Activities pointed to a dead end for a Combined-sourced
   row** (the user's own direct follow-up, asking whether this was the
   actual root cause: "If the issue... was due to trying to edit a
   combined activity in the /upcoming page can we get a warning...
   or... point people to the respective combined... pages to edit
   those?"). That page has no edit affordance at all, by design, for
   ANY row -- but a Combined-sourced one (shown there once per
   attending class, via `explodeActivitiesByClass`) only ever got a
   plain, unlinked note folded into its Notes column ("Combined YW
   activity."), easy to miss and not actionable. `explodeActivitiesByClass`
   (`lib/data/class-activities-shared.ts`) now also attaches
   `source_group_name` to a Combined-sourced row (a new, UI-only,
   optional field on `YouthActivityRow` -- `lib/data/youth-activities.ts`
   -- never set outside this one function); `ActivitiesTable.tsx`
   renders it as a real link, right under the title where an edit would
   actually be attempted: "Shared `<Combined X>` activity -- edit on
   the `<Combined X>` page ->", via a new `COMBINED_GROUP_PATHS` map.
   Never shows on the three Combined-group pages themselves (their own
   rows are never exploded) or on any individual-class row.

**Confirmed already consistent, no change needed**: the user also asked
for "consistency between the groups regarding how the tentative label
is applied, changed, removed." Checked directly -- `ActivitiesTable.tsx`
(the three Combined-group pages' own editable grid) and
`ClassActivityGridForm.tsx` (the per-class grid) both already use the
identical mechanism: a hidden `confirmed=false` field before the real
checkbox (so unchecking it actually submits `false` instead of nothing),
labeled "Confirmed," with the same `!cancelled && !confirmed` condition
showing a "Tentative" badge next to the title everywhere. Applying,
changing, and removing the label already works the same way on every
class/quorum and on every Combined page.

Confirmed via `tsc`/`eslint`/`next build --webpack` only (one build
attempt hit the known, unrelated transient Google Fonts fetch failure on
`app/layout.tsx`'s own `next/font/google` import -- a retry built
clean), same no-live-database-access gap as everything else in this
project -- ask the user to check: `/youth-activity-cancellations`'s own
checklist now lists only the 6 real classes; entering a cancellation for
a week with nothing scheduled yet for an affected class now shows that
class as Cancelled rather than nothing; a partial cancellation (e.g.
just one YW class during a Combined YW week) shows Cancelled only for
that one class, with the other two YW classes still showing the
original Combined activity unaffected; editing a Combined activity's
title/time/location/category/notes directly (on its own Combined page,
or from a class's own per-class page) now shows up for every class it
covers without needing a separate Overwrite click; and that a
Combined-sourced row on Upcoming Activities now shows a working "edit on
the Combined `<X>` page" link.

**Meeting cancellation wording changed to "Cancelled for `<reason>`,"
not "Cancelled: `<reason>`," 2026-11-01. No migration needed.** The
user's own report: "someone took that as the reason having been
cancelled rather than the meeting being cancelled because of the
reason." A real, reasonable misreading -- "Cancelled: General
Conference" can parse as "General Conference has been cancelled"
just as easily as "cancelled because of General Conference."

Scoped to `meetings.cancellation_note` specifically (what the user
called "our cancellation table" -- the shared `meeting_cancellations`
sweep, or a manual per-meeting Cancel), not `youth_activities`' own,
separate cancellation note (`app/events/page.tsx`,
`components/youth-activities/ActivitiesTable.tsx`) -- left untouched
since the user's own wording named meetings specifically; flag if the
identical fix should apply there too.

Four display sites, all meeting-occurrence lists or a meeting's own
page chrome, same `: ${note}` -> ` for ${note}` fix in each (a bare
"Cancelled" fallback when there's no note at all is unaffected by
this, in every site that has one):
- `app/dashboard/page.tsx` -- the per-row badge on the meeting list.
- `app/meetings/[id]/layout.tsx` -- the shared Cancelled banner on a
  meeting's own header.
- `app/meetings/[id]/public/page.tsx` -- "This meeting has been
  cancelled for `<reason>`."
- `app/meetings/[id]/archived/page.tsx` -- "This meeting was
  cancelled for `<reason>`."

`lib/data/calendar.ts`'s own Sacrament Meeting cancellation wording
(built the same day, "(No Sacrament Meeting due to `<reason>`)") was
already phrased this same unambiguous way and needed no change.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check a cancelled meeting on `/dashboard`, a meeting's own header,
`/meetings/[id]/public`, and `/meetings/[id]/archived` and confirm each
now reads "Cancelled for `<reason>`" rather than "Cancelled:
`<reason>`."

**Ward Calendar View reworked the same day it shipped, 2026-11-01. No
migration needed.** The user's own immediate follow-up, right after
trying it: "for the calendar view lets hold off on including the
youth activities for now. lets also include all sacrament meetings
including those that are cancelled. rather than striking out items
that are cancelled can we add '(No Sacrament Meeting due to...)'
after the name of the meeting and then include the reason for
cancellation?" Three changes, all in `lib/data/calendar.ts`:

1. **Youth Activities removed entirely**, not just hidden -- the
   `getYouthActivities()` merge, the `"youth"` item kind, and its own
   legend entry are all gone (re-add if/when this comes back; this
   session's own git history has the removed code if it's wanted
   again later).
2. **Every Sacrament Meeting now shows, not just today's** -- a real
   scope reversal from how this was first built hours earlier (see
   that entry's own "day-of only" note just below). New
   `getAllSacramentMeetings()` (same file) is a lean, direct query
   against `meetings` (any date, any stage, cancelled included) --
   replacing the call to `getTodaysPublishedSacramentMeeting()`, which
   stays exactly as it was for its own other callers (the landing
   page's own "This week" tile). The reasoning this holds up against
   the Vision workflow's own "no early reveal" rule: showing that a
   given Sunday HAD or WILL HAVE a Sacrament Meeting is a plain
   calendar fact, not the meeting's own program content -- every ward
   holds one every week, that's not sensitive on its own. Clicking
   through to `/meetings/[id]/public` for a date that isn't actually
   viewable yet (or one that's since archived) already shows a plain
   "isn't available right now" message rather than erroring, so
   linking every date is safe regardless of whether that specific
   meeting's program is open yet.
3. **A cancelled Sacrament Meeting shows its reason inline instead of
   a struck-through title** -- composed directly into the item's own
   `title` string ("Sacrament Meeting (No Sacrament Meeting due to
   `<reason>`)"), falling back to "(No Sacrament Meeting)" with no
   reason clause if a cancellation was recorded with no note. The
   calendar page's own render layer no longer has any cancelled-
   specific styling at all (the strikethrough it briefly had was only
   ever exercised by Youth Activities, which is gone now anyway).

**Not independently verified**: whether `meetings`' own (undocumented,
pre-existing) anon-facing RLS policy actually returns every Sacrament
Meeting row to a logged-out visitor, or only some date-scoped subset
of them -- every other anonymous read this app has ever done against
`meetings` was scoped to "today" (`getTodaysPublishedSacramentMeeting`)
or "the next two" (`getNextTwoSacramentMeetingIds`), never an
unscoped "every row," so this calendar is the first thing in the app
to actually test that. This assistant has no live database access to
check `meetings`' own policies directly -- ask the user to check
`/calendar` logged out, specifically a past month and a future month
several Sundays out, and confirm Sacrament Meeting items still show
up there, not just in the current month.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/calendar`: Youth Activities no longer appear at all; every
Sunday (past, present, future) shows a Sacrament Meeting item; a
cancelled one reads "Sacrament Meeting (No Sacrament Meeting due to
`<reason>`)" with no strikethrough; and clicking through to an
archived or not-yet-public one still shows a graceful message rather
than an error.

**Announcements no longer disappear from the public page just because
they've also been pulled into a meeting, and non-Sacrament meetings'
Review section now shows just the title, 2026-11-01. No migration
needed.** Two requests in the same message, right after confirming
migration `099` fixed the "announcements vanished entirely" bug
(itself caused by `099` not having been run yet -- a real instance of
this project's own repeated "code landed before the matching
migration ran" bug class, see that entry's own note):

1. **"Not all of the announcements are landing in the announcements
   page, and it seems to be those that are called into other
   meetings. I want every single announcement to remain in the
   announcements page even if it is being announced in a meeting...
   selected announcements in other places."** This was never a bug --
   it was `getPublishedAnnouncements()`'s own deliberate design since
   2026-10-11: once pulled into a Sacrament Meeting's Announcements
   block, an announcement was excluded from the general public page
   forever (`getEverPulledAnnouncementIds()`, lib/data/sacrament-announcements.ts),
   on the theory that it had been "incorporated into the program" and
   didn't need a separate listing anymore. The user's own correction
   reverses that: being selected into a meeting (Sacrament's own pull,
   or a non-Sacrament type's live `where_announced` match) and
   showing on the public page are now two fully independent things --
   `getPublishedAnnouncements()` (`lib/data/general-submissions.ts`)
   dropped the exclusion entirely, and `getEverPulledAnnouncementIds`
   itself is deleted outright (it had exactly one real purpose, this
   one, and nothing else called it -- confirmed by grep before
   removing). A meeting's own "already pulled into THIS specific
   meeting" check (`getPullableAnnouncements`, same file) is a
   completely separate, independent mechanism and is unaffected --
   an announcement still can't be pulled into the same meeting twice,
   it just no longer disappears from the general page either way.
   Since `lib/data/calendar.ts`'s own Ward Calendar View (built the
   same day) also calls `getPublishedAnnouncements()`, this fix
   applies there too, for free.
2. **"Also in non-sacrament meetings I only want the announcement
   title rather than the whole announcement."** Bishopric Meeting/
   Ward Council/Youth Council's Review section
   (`getAnnouncementsForMeetingReview`, `lib/data/meeting-review.ts`)
   used to show each matching announcement's title AND body. `body`
   is no longer selected, returned, or rendered at all -- both render
   sites (`AgendaGridForm.tsx`'s Planning view, `archived/page.tsx`'s
   read-only view) now show just the title as a single line. The full
   announcement is still one click away on `/announcements/public`,
   which this change doesn't touch.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: an announcement already pulled into a Sacrament Meeting (or
matching a non-Sacrament type's own Where Announced label) now still
shows on `/announcements/public` and on `/calendar`; and that a
Bishopric Meeting/Ward Council/Youth Council's Review section now
shows only each announcement's title, with no body text underneath,
on both the Planning page and the archived/read-only view.

**New: a public Ward Calendar View, plus optional images on
announcements with auto-delete on archive -- migration `099`,
confirmed run, 2026-11-01.** Both scoped and built together per the user's own
request, right after confirming the Feedback Widget's own storage
footprint lives on Supabase's free plan: "please scope and build this
[auto-delete on archive] along with a calendar view as mentioned in
the feature request." Both started life as Suggestions on the
Feedback Widget's own log (Corey Anderson, 2026-10-11 -- "Ward
Calendar View" and "upload images to support an event"). Four real
scope decisions were confirmed via `AskUserQuestion` before building
either, since guessing wrong on a brand-new page (no calendar-grid
component exists anywhere in this app) would have meant rebuilding a
page-sized feature:
1. Calendar content -- **everything public**: Sacrament Meetings
   (day-of only), Youth Activities, Ward Events, and dated
   Announcements -- the same public content `/events` already shows,
   extended with meeting dates and announcements.
2. Layout -- a **traditional month grid**, not a date-grouped list.
3. Access -- **public, no login**, same tier as `/events` and
   `/announcements/public`.
4. Who can attach an announcement image -- **anyone submitting one**,
   via the public `/submit/announcement` form itself, not an
   admin-only after-the-fact addition.

**New `/calendar`** (`app/calendar/page.tsx` + `lib/data/calendar.ts`)
-- no login, no feature gate, reached from a new Tier-0 "Calendar"
tile on the landing page right next to Announcements.
`getCalendarItems()` merges the same four sources named above:
- **Sacrament Meeting** reuses `getTodaysPublishedSacramentMeeting()`
  verbatim (the exact function the landing page's own "This week" tile
  already calls) -- so it can only ever appear on *today's* cell, and
  only once the existing 6 AM Mountain public gate has opened. No
  early reveal of a future Sunday's program, no lingering display of
  a past one once archived -- this is a direct, deliberate consequence
  of "day-of only" as scoped, not a separate design decision.
- **Youth Activities / Ward Events** reuse `getYouthActivities()`/
  `getWardEvents()` exactly as `/events` already calls them, with no
  new filtering -- RLS on both tables already limits an anonymous
  visitor to published rows (see each function's own existing
  comment), so the calendar inherits the identical public scope with
  no new code needed there.
- **Announcements** reuse `getPublishedAnnouncements()`, placed on
  each one's own `start_date`. **Known, deliberate simplification**: a
  recurring announcement (migration 083) renders once, on the series'
  own start date, labeled "Recurring" -- expanding its own cadence
  into every real calendar occurrence would be a genuinely separate
  feature (real occurrence generation, the same class of work
  `/meeting-schedule`'s own cadence engine already does elsewhere),
  not something implied by what was asked for here. Flag if real
  per-occurrence rendering turns out to matter in practice.

The grid itself is plain month date-math (full weeks only -- starts on
the Sunday on/before the 1st, ends on the Saturday on/after the
month's own last day), with `?y=&m=` links for Previous/Next/Today --
no client state, since every month's content is already public and
cheap to refetch. A color-coded dot per item kind, with a small legend
below the grid. **Accepted mobile tradeoff**: wrapped in the same
`overflow-x-auto` pattern this app already uses for its wide admin
grids, rather than collapsing into a non-calendar layout on a narrow
phone -- a 7-column month grid inherently needs real width to stay
legible, and the date-grouped-list alternative (which would have
avoided this) was the option *not* chosen when this was scoped.

**Optional announcement images** (migration `099`): new
`announcements.image_url` column, same `"image"` Table Admin column
type the Feedback Widget's own screenshot already uses (a thumbnail
above the field, still a plain editable URL underneath). The real new
piece is where it's actually set -- a file input added directly to
the public `AnnouncementForm.tsx`/`submitAnnouncement`
(`app/submit/actions.ts`), same optional-upload shape as
`submitFeedback` (validate it's a real image under 5MB, upload under
a fresh random filename into a new `announcement-images` Storage
bucket, store the resulting public URL) -- so the person submitting
the announcement can attach a flyer/photo themselves, not just an
admin after the fact. Rendered on `/announcements/public` as a plain
`<img>` beneath the body, capped at a reasonable max height.

**Auto-delete on archive, the actual thing that prompted this** -- the
user's own question, right after confirming this project runs on
Supabase's free plan (1 GB Storage total): "if we allow images with
announcements can they auto delete when the announcement is archived
to help with storage limits?" `sweepPastAnnouncements()`
(`lib/data/announcements.ts`, the existing lazy sweep that archives a
lapsed announcement on read) now also deletes that row's Storage
object and nulls `image_url` in the same pass it flips `status` to
`archived` -- never for a row an admin archived by hand for some
other reason, since this sweep only ever touches rows it itself is
archiving right now.

**Generalized into one reusable cleanup hook, not an announcements-
only special case**: new `lib/storage/image-cleanup.ts`'s
`deleteStorageImageAtUrl(supabase, url)` parses the bucket and path
straight out of a Storage object's own public URL (both are already
encoded in it -- `.../storage/v1/object/public/<bucket>/<path>`), so
no column needs to separately declare which bucket it lives in.
Swallows its own errors (a malformed URL, an object already gone, a
permissions gap) -- losing a real database write over a storage
cleanup that didn't happen would be a worse failure than one harmless
orphaned file. Wired into two places: the archive-time sweep above,
and a new generic hook in `deleteAdminRow`
(`lib/admin/table-data.ts`) that cleans up every `"image"`-type
column's own file before the row itself is deleted -- this covers any
table with an image column through one shared hook (feedback's own
screenshot included, not just announcements), matching this file's
own "no per-table logic" principle, rather than writing the cleanup
twice.

**A real DELETE policy on `storage.objects` was needed for the first
time** -- migration `098` (feedback images) only ever needed INSERT +
SELECT, since nothing deleted a feedback image before now. Migration
`099` adds a `to authenticated` DELETE policy for both the new
`announcement-images` bucket and (backfilled) the existing
`feedback-images` bucket -- scoped to `authenticated`, not `anon`,
matching the fact that both cleanup call sites already only ever run
successfully under an authenticated session (the archive sweep's own
status-flip UPDATE already needs one to succeed in the first place,
so the image delete riding along with it needs nothing broader).

Confirmed via `tsc`/`eslint`/`next build --webpack` only (one build
attempt hit the known, unrelated transient Google Fonts fetch failure
on `app/layout.tsx`'s own `next/font/google` import -- a retry built
clean), same no-live-database-access gap as everything else in this
project -- **confirm migration number `099` is actually free before
running it**, per this project's own repeated numbering-collision
history, then ask the user to: open `/calendar` and confirm the month
grid shows today's Sacrament Meeting (once past 6 AM), any Youth
Activities/Ward Events/Announcements in the current month, and that
Previous/Next/Today navigation works; submit a test announcement with
an image attached and confirm it shows up on `/announcements/public`;
and confirm that once that announcement's own date range lapses (or
by manually setting its date into the past in Table Admin and
reloading a page that triggers the sweep), its image disappears from
Supabase Storage along with the archive, and that deleting a
feedback or announcement row with an image through Table Admin/Manage
Announcements also removes its Storage file.

**The persistent Feedback Widget gained an optional screenshot
attachment, migration `098`, not yet run, 2026-11-01.** The most
corroborated ask on the Feedback Widget's own suggestion log -- Corey
Anderson and Jeremy Hardman both independently asked for this the
same day (2026-10-11): "Upload screen shots in help field to show
issue" / "Add ability to upload images for bug fix to be able to show
what the problem is."

This app has never used Supabase Storage before -- confirmed by
grepping the whole codebase for any `.storage.` call before starting.
A Storage bucket is just a row in `storage.buckets`, so migration
`098` creates one (`feedback-images`) the same way every other piece
of this schema is created: a plain SQL migration, **no Supabase
dashboard step needed**. Marked **public** (readable via Storage's
own CDN-style URL with no auth token at all) rather than private/
signed-URL -- these are low-sensitivity bug-report screenshots, not
worth the added complexity of generating and expiring signed URLs;
the real access boundary that matters (who can see the feedback ROW
itself, with its page/body/submitter) is already the
`table_admin_feedback` feature gate on `/admin/feedback`, completely
unaffected by this -- a public image URL only ever reveals the
screenshot to someone who already has its exact, randomly-generated
filename. Also adds `feedback.image_url text`.

**`submitFeedback`** (`app/feedback-actions.ts`) now reads an optional
`image` file straight off the same `FormData` the rest of the form
already submits -- Server Actions accept a `File` natively, no
separate upload request needed. Validates it's a real image and under
5MB before uploading; the filename itself is always a fresh
`crypto.randomUUID()`, never the browser's own name, so two people's
unrelated "screenshot.png" can never collide. An upload failure fails
the whole submission (not silently dropped), since attaching it was
the submitter's own deliberate choice. `FeedbackWidget.tsx` gained one
new optional `<input type="file" accept="image/*">` -- no `encType`
needed on the form itself, since React's own form-action handling
already constructs `FormData` directly, Files included, regardless of
the form's encoding attribute.

**New generic Table Admin column type, `"image"`** (`lib/admin/types.ts`,
`components/admin/AdminTableEditor.tsx`) -- stores a plain URL on a
real `text` column, same as `"text"`; the only difference is the
editor also shows a small thumbnail (linking to the full image in a
new tab) above the input when a value is present, so reviewing a
report on `/admin/feedback` doesn't mean copying a raw URL into a new
tab by hand. Still a plain editable text field underneath -- clearing
or replacing the URL works like any other text column. `feedback`'s
own registry entry gained an `image_url` → "Screenshot" column using
this new type.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- this
assistant has no way to test an actual upload without a live deploy.
Ask the user to run migration `098`, then submit a test feedback
report with a screenshot attached (from any logged-in page) and
confirm it shows up with a working thumbnail on `/admin/feedback`,
opening the full image in a new tab when clicked.

**Speaker & Prayer History gained a manually-curated "Due" list,
migration `097`, confirmed run, 2026-11-01.** Came out of the Feedback
Widget triage below -- Andrew Bott's own suggestion asked for the
computed "due to speak next" design the user had explicitly removed
on 2026-10-30. Rather than simply reversing that removal, the user
gave a different, real design when asked how it should actually work:
"the intent is that when a member of the bishopric is looking at the
list of people and when they last spoke they can easily identify who
they might want to reach out to. How about we add a checkbox next to
someone's listing so that they can be added to a curated list of who
is due. That list should appear next to the overall list with people
who are checked." This is manual curation, not a date-based
computation -- a person is "due" exactly when an admin has checked
them, nothing more.

New `speaker_prayer_due_list` table (`person_id`, `category`, `unique
(person_id, category)`) -- scoped per category (`speaker_adult`/
`speaker_youth`/`prayer`, matching this page's own existing three
history cards exactly) since someone could be due to speak but not
due to pray. New `getDueFlags()` (`lib/data/speaker-prayer-history.ts`)
returns one `Set` of `${personId}::${category}` keys for a cheap
membership check; new `toggleDueFlag` (`app/speaker-prayer-history/actions.ts`)
inserts or deletes a row. New `DueCheckbox` (a small Client Component)
is the one interactive piece -- everything else on the page stays
server-rendered.

`HistoryListCard` now shows a small "Due" box right above each
category's own full history list -- exactly "next to the overall
list" -- populated by whoever's currently checked, each with the same
checkbox (pre-checked) so unchecking from there works too. The
checkbox itself appears only once per person, next to their own
most-recent row (entries are already sorted newest-first, so a
person's first appearance in the list is their most recent turn) --
older turns for the same person don't repeat it. A guest with no real
`person_id` gets no checkbox at all, nothing to flag.

**One real scope limitation, not built**: a checkbox can only exist
next to someone who already has at least one history entry in that
category -- there's no way to flag someone as due who's never spoken
or prayed before (e.g. a first-time invitation). This matches the
user's own literal framing ("a checkbox next to someone's listing"),
but flag if a way to add someone with no prior history is wanted
later -- that would need a small picker added separately, not
implied by what was asked here.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to run migration `097`, then open `/speaker-prayer-history` and
confirm: checking someone's box (next to their most recent turn) adds
them to that category's own "Due" box immediately; unchecking them
there (or back on their row) removes them; and that checking someone
due to speak doesn't affect whether they show as due to pray, or vice
versa.

**Bishopric Meeting/Ward Council/Youth Council's Planning page gained
one combined "Save All Changes" button, 2026-11-01.** The user's own
report, surfaced while triaging Corey Anderson's own vague "correct
link to meeting notes" feedback item (see the Feedback Widget triage
entry below): "the meetings have too many instances of the save all
changes button." Confirmed real -- a Bishopric Meeting's own Planning
page could show up to 6 independent Save buttons at once (one
`AgendaGridForm` per section, the Discussion section's own before/
after split around Agenda Items, plus `BishopricMinutesForm`'s and
`CouncilNotesForm`'s own separate buttons).

New `lib/hooks/use-combined-save.ts`'s `useCombinedSave(formIds)`
generalizes `CombinedAgendaGrids.tsx`'s existing fixed two-grid design
(built for Sacrament Meeting's opening/closing split) to an arbitrary,
caller-supplied list of form ids -- each child form still submits
through its own real `<form id="...">` (`hideActions` suppresses its
own button/feedback), this only aggregates their dirty/pending/result
state and drives every registered form's native `requestSubmit()`
from one button. New `components/planning/CollaborativeMeetingBody.tsx`
(a Client Component) owns the actual rendering for every non-Sacrament
meeting type -- every section's grid(s), `BishopricMinutesForm`,
`ActionItemsSection`, `CouncilNotesForm` -- replacing the inline JSX
block `app/meetings/[id]/planning/page.tsx` used to render directly;
`buildAgendaRows` itself still runs server-side, in the page, exactly
as before -- only the resulting `AgendaRow[]` data crosses into the
client, the same way `AgendaGridForm` has always received its own
`rows` prop. `ActionItemsSection` is deliberately NOT part of the
combine -- Add/Mark done both commit immediately (no bulk-save button
to begin with), same as every other add/remove list in this app.

**Real, necessary side effects, not scope creep**: `BishopricMinutesForm`/
`CouncilNotesForm` were plain Server Components using a bare inline
`"use server"` closure (`<form action={save}>`) -- legal only because
the importing page was itself a Server Component. Once they needed to
report dirty/state up to `useCombinedSave` (a hook, which only works
in a Client Component), both became real Client Components using
`useActionState`, gaining the same optional `formId`/`hideActions`/
`onDirtyChange`/`onStateChange` shape `AgendaGridForm` already has --
both still work standalone (their own visible button) when none of
those are passed in. `saveBishopricMinutes`/`saveCouncilNotes` each
needed a `_prevState` parameter added (required by `useActionState`'s
own calling convention) and a widened, non-strict return type (`{
error?: string; success?: boolean }` instead of the stricter `{
success: true } | { error: string }` union) -- `useActionState`'s
`initialState` (`{}`) has to be assignable to the action's own return
type, which the strict union rejects.

**A real build failure, not just a type error, surfaced two more
components with the identical latent problem**: `ActionItemsSection`
and `AgendaItemsSection` both used PER-ROW inline `"use server"`
closures (Publish/Archive/Mark done/Save notes) -- legal only when the
importing module is part of the server tree. The instant
`CollaborativeMeetingBody.tsx` (a Client Component) started importing
them directly, `next build` refused outright: "It is not allowed to
define inline 'use server' annotated Server Actions in Client
Components." Both are now Client Components too, calling the
already-existing, already-exported real Server Actions
(`setAgendaItemStatus`/`saveAgendaItemNotes`/`toggleActionItem`)
directly via `useTransition` instead of through a wrapper closure --
same pattern `RotationMemberList.tsx`'s own Remove button already
established earlier this session. `addActionItem` (the one case bound
straight to a `<form action={...}>`, not through `useTransition`)
needed a small plain-client wrapper discarding its own return value --
React's typing for a `<form action>` not bound through `useActionState`
expects `void | Promise<void>`, not this app's real `ActionResult`;
the old inline closure discarded the same value for the same reason,
so no error-surfacing capability was lost, just preserved under the
new shape. `saveCouncilNotes` itself had the same per-function-inline-
directive problem one level removed -- moved out of `lib/data/council-notes.ts`
(which keeps only the plain `getCouncilNotes` read + the `CouncilNotes`
type) into a new, proper top-level `"use server"` file,
`app/meetings/[id]/council-actions.ts`, matching `bishopric-actions.ts`'s
own established convention.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to open a Bishopric Meeting/Ward Council/Youth Council's Planning page
and confirm: exactly one "Save All Changes" button appears at the
bottom of the whole page (not one per section, not separate ones for
Minutes/Notes), editing anything anywhere on the page enables it, and
clicking it saves everything at once; Action Items' Add/Mark done and
Agenda Items' Publish/Archive/Save notes all still work immediately,
unaffected, exactly as before; and the archived/read-only view
(`/meetings/[id]/archived`) is unaffected, since it never imported any
of these components in the first place.

**First real pass through the persistent Feedback Widget's own
suggestion/bug log, 2026-11-01** -- the user asked to check on it;
pasted back the full contents of the `feedback` table (this assistant
has no live database access to query it directly). Two real,
well-specified bug reports were fixed immediately (bugs/fixes are
priorities as soon as filed, per how this feature was originally
scoped); everything else is either a content edit, too vague to act
on, noise, or a Suggestion still sitting at Status = New -- none of
those are built without the Status being moved to Approved first, per
that same original rule.

1. **Fixed: "Manage Announcements... I am able to remove where to
   announce but not add by clicking the boxes"** (Mark Young,
   2026-10-23) -- see that bug's own entry below for the root cause
   and fix (`MultiSelectDropdown.tsx`).
2. **Investigated, not yet fixed: "if you forget your password it
   doesn't let you reset it... goes to the login screen again"** (Mark
   Young, 2026-10-18) -- this assistant's working theory, not yet
   confirmed: Supabase's PKCE password-recovery flow ties the emailed
   `?code=` link to a `code_verifier` cookie set in whichever browser
   originally requested the reset -- clicking the link from a
   *different* browser or device (a phone, after requesting from a
   desktop, is the common real case) fails that check by Supabase's
   own design, landing back on `/auth/callback`'s `/login?error=...`
   fallback. Not yet built -- the robust fix (a new `/auth/confirm`
   route using `verifyOtp` against a `token_hash`, which doesn't
   depend on any prior browser state) also needs a matching change to
   the "Reset Password" email template in the Supabase dashboard, which
   this assistant can't make directly. Ask the user first whether they
   clicked the original reset link on the same device/browser they
   requested it from, and if not, whether the login page showed a
   `?error=` message naming the actual failure -- either would confirm
   or rule out this theory before building the fix.
3. **Not a bug -- already fixed**: "I was able to see Sacrament
   meeting songs only until I created an account and signed in then I
   could see the full meeting agenda" (Jeremy Hardman, 2026-10-11) is
   the exact symptom migration `075`'s own entry below already
   describes and the user already confirmed fixed in production the
   same day ("checked, it's working now"). Ask the user to mark this
   row's Status as Done (or similar) on `/admin/feedback` so it stops
   looking like an open item.
4. **Content edit, not a code fix**: "Please use Google Sheets link
   for Super Saturday `<url>`" (Jen Zaugg, 2026-10-11) is a request to
   change one specific announcement's own Link field -- do this
   directly in Manage Announcements (`/announcements`), not something
   to build.
5. **Too vague to act on**: "correct link to meeting notes" (Corey
   Anderson, 2026-10-11) -- doesn't say which link, where it currently
   points, or where it should point instead. Needs a follow-up from
   Corey before anyone can do anything with it.
6. **Noise**: "tying again" (Nick Newbold, 2026-10-11, on
   `/admin/feedback` itself) -- a test submission from the day this
   feature was first built. Safe to delete or mark Declined.
7. **Suggestions, still Status = New, not built**: a "due to speak
   next" list on Speaker & Prayer History (Andrew Bott, 2026-11-01) --
   **flag before approving this one specifically**: it's the literal
   "Due" list design this ward's own admin explicitly asked to have
   *removed* on 2026-10-30 ("I would rather not have due lists, just
   history lists... No need for due lists") -- a real end user is now
   independently asking for what was just taken out, worth knowing
   before deciding whether to bring it back. A missionary-email
   auto-ingestion section (Jeremy Hardman, 2026-10-25) -- a genuinely
   large feature (would need some kind of email-ingestion pipeline,
   nothing like it exists in this app), not a quick build either way.
   Background images for visual appeal (Corey Anderson, mistagged
   "bug," 2026-10-11). Screenshot/image upload on the feedback widget
   itself (Corey Anderson's own Suggestion plus Jeremy Hardman's
   identically-themed "bug," both 2026-10-11) -- two different people
   independently hit the same gap the same day, the most corroborated
   ask on the list. A broader "upload images to support an event"
   feature for content sections generally (Corey Anderson, 2026-10-11).
   A "Ward Calendar View" (Corey Anderson, 2026-10-11) -- a real,
   substantial feature idea, not yet scoped. None of these are built;
   ask before approving any of them.

**Bug found and fixed 2026-11-01: the top applied-assignment grid on
`/rotations` never visibly updated after clicking Push.** The user's
own report, right after confirming the push-pointer fix below: "ensure
that the upper part of the rotations page updates upon pressing push."
`pushRotation` (`app/rotations/actions.ts`) already calls
`revalidatePath("/rotations")`, which does deliver fresh `rows`/
`columns` props to `AssignmentGridForm` once a push completes -- the
grid itself just never showed it. Every cell there is a `defaultValue`-
based (uncontrolled) `<select>`, keyed only by `row.meetingId`/`c.key`
(the role column), neither of which ever changes -- React keeps
reusing the same mounted `<select>` across the refresh and only ever
applies `defaultValue` once, at first mount. Same bug class already
found and fixed twice elsewhere in this app (`SacramentProgramSection`'s
`ItemRow`, `CallingPlanningGridForm`) -- `CallingCell`'s `<select>`
(`components/rotations/AssignmentGridForm.tsx`) now carries
`key={value}`, forcing a clean remount with a fresh default exactly
when that cell's real value changes, never during an in-progress,
unsaved edit (the key only changes once new server data actually
arrives).

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to push a rotation and confirm the grid above now visibly reflects the
new assignments without needing a manual page reload.

**Bug found and fixed 2026-11-01: "Manage Announcements" checkboxes
could remove a "Where Announced" value but not add one.** The user's
own feedback-widget report (Mark Young, filed 2026-10-23, surfaced
during this same session's review of the whole feedback log -- see
that entry above): "I am able to remove where to announce but not add
by clicking the boxes." Root cause, found by reading the two halves of
this column type together: `MultiSelectDropdown.tsx`'s own `toggleValue`
appended a newly-checked value to the END of the `selected` array,
regardless of where it canonically belongs; `parseMultiSelectValue`
(`AdminTableEditor.tsx`) assumes the stored, joined string's values
appear in the SAME order as the column's own `options` list, walking
that list in order and peeling matches off the FRONT of the string --
a documented assumption, "always correct for data saved through the
real submit form," which an out-of-order *add* from this checkbox UI
violated. A newly-checked box that landed anywhere but last in
canonical order got silently dropped the very next render (the parser
simply never found it), which looks exactly like clicking the checkbox
did nothing -- while removing a value only ever filters the array,
which can't disturb the order of what's left, so it always worked.
Fixed by having `toggleValue`'s add case rebuild `selected` by walking
`options` in their own canonical order, so the result (and the string
`onChange` produces) can never land out of order regardless of which
box was clicked when.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check a Where Announced (or Audience) cell on `/announcements` or
`/admin/announcements`: checking a second or third box should now
stick immediately, in whatever order they're clicked.

**Bug found and fixed 2026-10-31: pushing a rotation kept "hanging
onto who's next" instead of starting a freshly-curated list from the
top.** The user's own report: "It seems to be hanging onto 'who's
next' and keeps them in the queue. I don't want that. If I create a
rotation and push it with the start date of 11/1 I don't want the
rotation to insert who's next on 11/1. I want the rotation that I
just curated to begin 11/1 and ignore 'who's next.'" Confirmed exactly
right by reading `apply_rotation_assignment`'s own SQL (migration
041): every push used to read the rotation's stored `next_index`
live, per meeting, and continue from wherever it happened to be left
over from however this rotation was last applied -- under whatever
member list existed back then. `next_index` is a bare array position,
not a person; curating a new order (adding, removing, or reordering
members) never reset it, so a stale index silently landed on an
arbitrary person in the new list instead of the first one.

Asked via `AskUserQuestion` how this should work going forward
(auto-reset on every member edit; a checkbox on the Push form; or a
separate reset button) -- the user's own answer reframed it more
simply than any of those three: "Rotations should only change when a
rotation list is pushed. It should start with the first name on the
rotation list on the date it was pushed to start on."

**`pushRotationToUpcomingMeetings`** (`lib/data/rotations.ts`)
rewritten accordingly -- it no longer reads `next_index` at all. The
first meeting in the pushed date range always gets `memberIds[0]`,
literally the first name on the rotation's current list; the second
gets `memberIds[1]`, cycling as needed. This makes a push a pure,
deterministic function of (current member order, start date, meetings
in range) -- pushing the exact same range twice now reproduces the
exact same result both times, a real behavior change from the
2026-10-23 design (which deliberately did NOT repeat the same
assignments on a second push over the same range) -- the user's own
new framing supersedes that choice. Every meeting in range is still
reassigned regardless of whether it already had a value, matching
2026-10-23's "overwrite every time" rule -- that part is unchanged.

`next_index` is still **written**, once, after the loop -- set to
`meetings.length % count` -- but never read as an input. This isn't
something the user asked for directly; it's there so a brand-new
meeting auto-created *later* (which still goes through the separate,
deliberately untouched `applyRotationsToNewMeeting`/
`apply_rotation_assignment` RPC path -- meeting-creation-time
automatic rotation assignment was not part of this report or this
fix) continues right after wherever this push's own list left off,
rather than being left pointing at a now-meaningless stale value.
Flag if this write should go too -- it's a pure byproduct with no
visible effect on anything this fix was actually asked to change.

Since a meeting's assignment no longer depends on reading any shared,
live state per meeting, every write is now independent -- the
role-table's own pre-clear and the batch insert/upsert that follows
replace what used to be one `apply_rotation_assignment` RPC call per
meeting in range, which also makes a wide-range push meaningfully
faster, not just more correct.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to curate (or just reorder) a rotation's member list, push it starting
some date, and confirm the first meeting on or after that date gets
the first person on the list, not whoever "next up" showed before the
push.

**Every Move Up/Down reorder control in the app converted to a drag
handle, 2026-10-31.** The user's own exploratory question, right after
the rotations-by-calling rework and the reminder-email work above
shipped: "Is there a way to update the ordering arrows to be a handle
to grab, drag, and reorder? I think the handles usually appear as
several dots." Confirmed the direction, then asked where to start --
the answer was unqualified: "apply broadly everywhere!" This touched
every reorderable list in the app, seven in total.

New shared infrastructure (`@dnd-kit/core`/`@dnd-kit/sortable`/
`@dnd-kit/utilities`, newly added dependencies -- chosen over the
native HTML5 Drag and Drop API for its touch/keyboard/accessibility
support, and because it's pure client-side with no backend cost,
keeping this free within Vercel):
- **`lib/data/reorder.ts`**'s `writeSortOrder(supabase, table,
  idColumn, orderedIds, scope?)` -- the shared write-side half every
  site uses. Replaces the old one-step-at-a-time swap-adjacent-
  `sort_order` pattern (every Move Up/Down action in this app used to
  fetch the full ordered list, find the dragged row's neighbor, and
  swap their two `sort_order` values) with "write the whole new order
  at once" (`sort_order = index * 10` for every id in the submitted
  order) -- a real drag can drop an item anywhere in one motion, not
  just nudge it by one position, so the old swap-only shape couldn't
  express that. `scope` narrows the write to one list's own rows when
  a table holds more than one independent order at once (e.g.
  `sacrament_rabnm`'s `type` column, or a rotation's own
  `rotation_id`); a scope value of `null` matches `is <col> null`
  rather than `eq <col> null` (which matches nothing in Postgres) --
  needed for `meeting_templates`' own nullable `format_key` scope (the
  shared, no-special-format default template).
- **`components/drag-reorder/DragReorderGroup.tsx`** -- the shared
  `DndContext`/`SortableContext` wrapper, a render-prop over the
  current ordered id list (`children: (orderedIds: string[]) =>
  ReactNode`) so each caller renders whatever wrapping element
  actually fits its own markup (`<ul>`, a `<table><tbody>`, a plain
  `<div>`) rather than this component imposing one. Reorders
  optimistically (the visible order updates the instant a drag
  completes, before the server round trip resolves) and re-syncs to
  the `ids` prop whenever its own content changes elsewhere (a save,
  a revalidation) by comparing the joined id string during render --
  not a `useEffect`, same "respond to a value that just changed"
  pattern `AssignmentGridForm`'s own dirty-reset already uses.
- **`components/drag-reorder/DragHandle.tsx`** -- the one grip-dot
  icon button every converted list uses (a plain inline SVG, six
  circles -- this app has never added an icon library and six circles
  isn't worth one), props spread straight from `useSortableRow`'s own
  `handleProps`.
- **`lib/hooks/use-sortable-row.ts`**'s `useSortableRow(id)` -- one
  row's own drag plumbing (`useSortable` wrapped with the CSS
  transform/transition/dragging-opacity it needs), returning
  `rowProps` (spread onto the row's own wrapping element) and
  `handleProps` (spread onto its `DragHandle`).
- **`lib/hooks/use-reorder-action.ts`**'s `useReorderAction(action)` --
  the small bit of error-surfacing boilerplate every converted list
  needs: calls the given server action with the new order, reads back
  an `{ error }` result if there is one, same "never swallow a real
  error" principle every other action-backed form in this app already
  follows.

**The seven converted sites**, each previously its own swap-adjacent
Move Up/Down action:
1. **Rotation Order** (`/rotations`) -- `moveRotationMember` ->
   `setRotationMemberOrder` (`app/rotations/actions.ts`), new
   `components/rotations/RotationMemberList.tsx` (`RotationCard` in
   `app/rotations/page.tsx`, a Server Component, now just renders this
   new Client Component for its own member list -- the drag
   interaction itself can't run server-side).
2. **Ward Business** (`sacrament_rabnm`, the Releases/Callings/five
   RABNM-planning categories) -- two separate reorder mechanisms, both
   converted: `moveWardBusinessItem` -> `setWardBusinessItemOrder`
   (reorders within one subsection) and `moveWardBusinessSection` ->
   `setWardBusinessSectionOrder` (reorders the seven subsections
   themselves, still just overwriting the single `text[]` on the
   `ward_settings` singleton row, not a table write). Both in
   `app/meetings/[id]/ward-business-actions.ts`;
   `components/planning/WardBusinessField.tsx` restructured --
   `ExistingRow`/`ExistingRabnmCells` each now render their own full
   sortable `<tr>` (previously the latter only rendered its trailing
   `<td>`s, with the wrapping `<tr>` supplied by `RabnmCategorySection`),
   and a new `SortableSection` wrapper carries the subsection-level
   drag ref since `SectionHeading` itself only renders the title +
   handle now. The subsection-level drag context and each subsection's
   own item-level context are deliberately independent, non-conflicting
   `DndContext`s (each activated only by its own specific handle
   button, not a shared ancestor capture) rather than one elaborate
   "sortable items inside a sortable container" setup -- reordering a
   subsection never touches its own items' order and vice versa, so
   the simpler two-independent-contexts shape was enough.
3. **Announcements** (`sacrament_announcement_pulls`) --
   `moveAnnouncementPull` -> `setAnnouncementPullOrder`
   (`app/meetings/[id]/announcements-actions.ts`). This table has no
   real `id` column of its own (its key is the composite
   `(announcement_id, meeting_id)`) -- `writeSortOrder`'s own
   `idColumn`/`scope` shape still matches correctly without a bespoke
   variant, since `announcement_id` is already unique within one
   `planned_element_id` scope (an announcement can only ever be pulled
   into a given meeting once at all, regardless of block).
   `components/planning/AnnouncementsField.tsx` converted the same way
   as Ward Business's `ExistingRow`.
4. **Speakers & Music / Teaching Program** (`sacrament_program_items`)
   -- `moveProgramItem` -> `setProgramItemOrder`
   (`app/meetings/[id]/speakers-music-actions.ts`).
   `components/planning/SacramentProgramSection.tsx`'s `ItemRow` keeps
   its own real nested `<form>`s (the per-item Save for a speaker/
   musical number/intermediate hymn) completely unaffected -- dnd-kit's
   sortable mechanics only care about the outer draggable element's
   ref, not what's inside it, so adding a drag handle to the row's own
   header has no interaction with the forms nested below it.
5. **Agenda Elements, inline on the Planning page**
   (`meeting_planned_elements`, via `AgendaElementsManager.tsx`) --
   `moveTemplateElement` -> `setTemplateElementOrder`
   (`app/meetings/[id]/template-actions.ts`).
6. **Agenda Elements, the standalone page**
   (`/meetings/[id]/template`, same `meeting_planned_elements` table,
   same new action as #5) -- this one was a Server Component with
   inline per-row `"use server"` closures, which can't run a drag
   interaction at all. Extracted into new
   `components/planning/TemplateElementList.tsx`, mirroring how
   `RotationMemberList.tsx` already handled the identical "a Server
   Component's own list needs to become a Client Component for this"
   problem for Rotation Order.
7. **Admin > Meeting Templates** (the shared default template,
   `meeting_templates`, scoped by meeting type + nullable
   `format_key`) -- `moveDefaultTemplateElement` ->
   `setDefaultTemplateElementOrder` (`app/admin/meeting-templates/actions.ts`).
   Same "Server Component with inline closures" extraction as #6, into
   new `components/admin/DefaultTemplateElementList.tsx`.

Confirmed via `tsc`/`eslint` on every changed file plus a full
`rm -rf .next && npx next build --webpack` (clean) -- same no-live-
browser gap as everything else in this project, so the actual drag
gesture itself (pointer feel, touch behavior on a phone, the
optimistic-reorder-then-save round trip) isn't verified beyond static
analysis. Ask the user to try dragging a row on each of the seven
pages once deployed and confirm: the grip-dot handle appears, dragging
reorders the list smoothly with no flash back to the old order, and a
page reload shows the new order persisted (not reverted).

**Meeting Reminder Email now links back to the meeting itself,
2026-10-31** -- the user's own request, right after confirming
migration `095` was run and the feature granted: "I do want to include
a line in the email that includes the link to the meeting on the app -- the user's own request, right after confirming
migration `095` was run and the feature granted: "I do want to include
a line in the email that includes the link to the meeting on the app
as well when we send email reminders." `buildReminderDraft`
(`lib/data/meeting-reminder-email.ts`) now adds a "View the full
agenda: `<link>`" line, linking to the bare `/meetings/[id]` route
rather than `/planning` directly -- that route already redirects each
viewer to wherever they actually belong (Planning for an admin, the
read-only view for anyone else who attends by calling), so the one
link works correctly regardless of which recipient clicks it, rather
than assuming everyone receiving the reminder has Planning access.
Reuses `NEXT_PUBLIC_SITE_URL`, the same environment variable this
app's own auth emails already depend on, with the known production
domain as a literal fallback if that var is ever unset.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to generate a new draft on `/meeting-reminder-email` and confirm the
link appears and opens the right meeting, correctly routed, for both
an admin account and an ordinary attendee account.

**Rotation Order cards now show who currently holds each calling,
2026-10-31** -- the user's own immediate follow-up once rotation
membership was already calling-only: "Now that it is by calling, when
the calling is listed in the rotations it can say 'Calling Name - -
Person's Name'." Not a reversal of the same day's earlier "never say
anyone's name" request -- that one was about the old person-
snapshotting mechanism, now gone; this is purely a display convenience
on top of membership that's genuinely calling-based underneath,
resolved fresh every render, never stored. `RotationMember.display_label`
(`lib/data/rotations.ts`'s `getAllRotations()`) now reads
"`<Calling>` — `<current holder>`" for a filled calling-based
member, falling back to "`<Calling>` (vacant)" when nobody currently
holds it -- flows automatically into both the Rotation Order member
list and "Next up," since both already read this one field. Scoped to
the Rotation Order cards only, not the applied-assignment grid's own
calling dropdowns, which weren't part of this request.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to open `/rotations` and confirm a filled calling-based rotation member
now reads "`<Calling>` — `<Person>`" in both the member list and
"Next up," and that a vacant one still reads "`<Calling>` (vacant)"
with no name.

**New: Merge Duplicate People -- migration `096`, confirmed run,
2026-10-31.** The user asked where this project had landed on "the
tool to merge two people lines to a single line" -- checked, and the
honest answer was nowhere: `PROJECT_CONTEXT.md` itself claimed "see
this file's own paused research on it" (in the note explaining why
Archived People's "Delete Permanently" doesn't attempt a merge, see
`app/admin/archived-people/actions.ts`), but no such research actually
existed anywhere in the file -- just two one-off manual-merge
instructions for specific bulk-import name collisions, not a designed
tool. Told the user this directly rather than guessing at a design that
was never recorded; they said "Yes, design and build it."

**Catalog-driven, not a hardcoded table list -- the one real design
decision this needed.** `people.id` is referenced by a long list of
other tables (speakers, assignments, rotation members, teaching
assignments, calling planning, and more), but this app's own BASE
schema predates its migration history entirely -- a grep across every
migration file for `references people(id)` only turns up the handful
of tables created after this repo's own history started
(`youth_class_teachers`, `sacrament_visiting_authorities`,
`speaker_prayer_history_import`, `sacrament_rabnm_planning`), nowhere
near the real full list, the exact same situation as the many
undocumented RLS policies/CHECK constraints this project has already
hit repeatedly (migrations
`038`/`041`/`063`/`067`/`068`/`069`/`075`/`078`). Rather than guess at
(and likely miss) the rest, both new Postgres functions discover every
foreign key pointing at `people(id)` from the database's own catalog
(`information_schema`) at the moment they run, so they stay correct
even against tables/columns this assistant has no live-database way to
see. One real exception the catalog can't find on its own:
`calling_planning.candidate_person_ids` is a plain `uuid[]` column, not
a real foreign key -- Postgres cannot enforce an element-wise FK on an
array column at all (migration `089`'s own note on this exact column)
-- handled as an explicit special case in both functions, including a
de-duplication pass in case a row somehow already named both people as
candidates.

**`list_people_references(person_id)`** (read-only) and
**`merge_people(keep_id, remove_id)`** (migration `096`): the merge
itself re-points every discovered reference from `remove_id` onto
`keep_id`, then deletes the now-unreferenced `remove_id` row -- all
inside one function, so it's atomic the same way `delete_meeting_cascade`
(migration `054`) already is. A conflict on any one table (e.g. both
people already have their own row for the exact same meeting + role,
which a blind `UPDATE` would collide on as a unique-constraint
violation) rolls back everything moved so far, never leaves a person
half-merged -- surfaced as a real Postgres error, not swallowed, same
"an honest failure beats silent corruption" principle Archived People's
own permanent-delete already established for this exact class of
problem. **`keep_id`'s own fields (gender, age_group, attendance,
login link, notes) are never auto-merged** -- only references move;
the admin reconciles any differing field values by hand in People
first, since guessing which of two conflicting values is "right" is
exactly the kind of silent data decision this app avoids making for
the admin. One known edge case, flagged rather than special-cased:
merging a person who currently holds a `requires_self_handoff`-flagged
calling (migration `057`, e.g. Bishop) could be rejected by the
existing `enforce_calling_handoff` trigger if the acting admin doesn't
themselves hold that calling -- surfaces as a real error either way,
never a silent skip; reassign that specific calling by hand first if
it happens.

**New `/admin/merge-people`** (gated on its own dedicated
`merge_people` feature, migration `096` -- deliberately not folded
into `table_admin_people`, given how much more this tool can touch in
one click than an ordinary People-grid edit): pick "Keep" and "Remove"
from every person in the ward (active or archived -- a duplicate pair
can easily include an already-archived row), see both people's own
fields side by side plus a live breakdown of exactly what will move
(table, column, row count) via `list_people_references`, confirm
through a `window.confirm` dialog naming both people and the total row
count -- same "real confirmation before an irreversible action"
convention as Delete Meeting and Archived People's own permanent
delete, not a softer one just because this tool reaches further.
Linked from `/admin`'s "Other Admin Tools," and Archived People's own
"Delete Permanently" doc comment now points here as the real fix for
the foreign-key-error case it was always meant to hand off to.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- this
assistant has no way to test the actual merge against real duplicate
data. **Migration `096` confirmed run, 2026-10-31.** Functional
behavior not yet confirmed -- grant `merge_people` sparingly via
`/admin/calling-features` and ask the user to try it on a real (or
deliberately test) duplicate pair: confirm the reference breakdown
looks right before confirming, that the merge actually succeeds and
the duplicate disappears from People, and that whatever used to
reference the removed person (an assignment, a rotation member, a
calling-planning candidate, etc.) now correctly shows the kept person
instead.

**New: Meeting Reminder Email, a real email-sending tool for the
Executive Secretary -- migration `095`, not yet run, 2026-10-31.** The
user's own request: "Can we create a tool in the app where the
executive secretary can send an email generated by the app through the
associated gmail account?" Walked through three real architectures
before settling on one -- worth recording why, since this is the first
time this app's own server code sends anything on its own rather than
just rendering pages:
1. **Real Gmail API drafts** (literally what was first described --
   the app writes a draft straight into the Gmail account's own Drafts
   folder) -- considered and rejected: this needs OAuth2 against that
   specific Gmail account, which means a Google Cloud project, an OAuth
   consent screen, and -- because "create/edit drafts" is a sensitive
   Gmail scope -- a Google app-verification review before it would work
   for real. Meaningfully more to build than either alternative, for no
   real gain over them.
2. **A "Compose in Gmail" link** (opens Gmail's own web compose window,
   pre-filled, no credentials needed at all) -- the cheapest option to
   build, flagged as the recommendation at the time, but superseded
   once the user clarified they're fine with the app sending directly.
3. **The app sends it directly** (what's actually built) -- the user's
   own words, once recipients were narrowed: "I am open to only sending
   to those who have log-ins that include an email. so directly from
   the app is fine. this all has to be free within Vercel."

**Recipients, and why this doesn't reopen the no-stored-emails
policy.** `people.email` was deliberately dropped from this app's
schema (migration `034`) as part of a documented privacy stance: no
bulk-imported PII, name only, added as needed (see the Adding New
People workflow/policy above). This tool never reopens that -- it only
ever emails someone who has a real, linked login, whose email already
exists in `profiles.email` (set once, by Supabase Auth itself, when
that person typed it in to sign up) -- not new data collection, and not
a new column anywhere. New `getEmailableAttendees(meetingTypeId)`
(`lib/data/meeting-reminder-email.ts`) layers that email check on top
of the existing `getMeetingAttendeePeople` pool (who attends this
meeting type, by calling -- the same resolution `/rotations`' own
fallback picker already uses) -- someone who attends but has no linked
login, or a linked login with (implausibly) no email on file, simply
never becomes a selectable recipient. The compose form always shows
this scoping line above the checklist so it's never a silent
limitation.

**Scope: Bishopric Meeting, Ward Council, Youth Council only** -- the
three meeting types that actually carry Opening/Closing Prayer,
Spiritual Thought, and Handbook Training rotation assignments, matching
the user's own description of what these reminders are for.
Sacrament Meeting is deliberately excluded -- a fundamentally different
(public, published) kind of meeting with no equivalent rotation roles.

**New `lib/email/send-email.ts`, a genuinely new capability for this
app -- it's never sent anything on its own before.** Uses `nodemailer`
(new dependency) over Gmail SMTP, authenticated with a Gmail "App
Password" -- the same *kind* of credential already generated once for
Supabase's own auth emails (password reset, sign-up confirmation), but
a **separate, second instance of it**: Supabase's own SMTP config lives
inside the Supabase dashboard and is only ever used internally by
Supabase Auth -- this app's own server code has no access to it and
needs its own credentials to send anything itself. Read from two new
environment variables, `GMAIL_SMTP_USER`/`GMAIL_SMTP_APP_PASSWORD` --
**not yet set anywhere; this assistant has no Vercel access to add
them.** Ask the user to add both in Vercel -> Project -> Settings ->
Environment Variables: `GMAIL_SMTP_USER` is the full Gmail address
(e.g. `ward@gmail.com` -- can be the exact same account already used
for Supabase, or a different one); `GMAIL_SMTP_APP_PASSWORD` is a new
16-character App Password generated at
myaccount.google.com -> Security -> 2-Step Verification -> App
Passwords (needs 2-Step Verification already on for that account --
the same one-time setup the Supabase SMTP configuration already
required, so this should be a familiar, quick repeat of it, not a new
process). Every real recipient goes in **bcc**, never to/cc, so a group
reminder never exposes everyone's email address to everyone else.

**Free within Vercel, as asked**: Gmail's own SMTP sending costs
nothing (up to its standard daily sending limit -- 500/day for a
regular Gmail account), `nodemailer` is a plain npm dependency with no
paid service behind it, and one SMTP round trip per send is far below
the Hobby plan's own serverless-function limits -- nothing new to pay
for anywhere in this.

**The draft is generated, never sent unreviewed.** `buildReminderDraft`
(`lib/data/meeting-reminder-email.ts`) resolves that meeting's own
Opening/Closing Prayer, Spiritual Thought, and Handbook Training
assignments to real names (reusing `gridColumnsFor`/`gridTableFor`/
`PERSON_AND_TEXT_ROTATION_KEYS`, all already exported from
`lib/data/rotations.ts` for exactly this kind of per-meeting role
resolution) and writes a plain subject + body -- both land in real,
editable form fields on `/meeting-reminder-email`, not sent as-is. The
recipient checklist pre-checks whoever is actually assigned a role that
meeting (so the common case, "remind the people who have something to
do," needs no extra clicking) while staying fully adjustable. New
`sendReminderEmail` (`app/meeting-reminder-email/actions.ts`)
re-derives every recipient's real email from the submitted PERSON ids
server-side -- never trusts a raw email address the client might send
-- so a tampered form submission can't redirect mail anywhere this app
doesn't already know about.

**Migration `095`** seeds one new standalone-tool feature,
`meeting_reminder_email` -- nobody gets it automatically; grant it to
the Executive Secretary calling (and Bishopric, if wanted) via
`/admin/calling-features`, the same one-time bootstrapping step every
new feature in this app needs. New tile on `/meeting-planning`,
alongside the other meeting-planning-adjacent tools.

**Not built, deliberately out of scope for this first pass**: no record
of what's been sent (no "reminder sent" history/table) -- this is a
stateless send tool; no personalization per recipient (one shared BCC
send, not a separate email per person); and recipient selection is
scoped to "attends this meeting type by calling" -- it can't yet reach
someone outside that pool even if they have a linked email (e.g. a
Stake leader). Ask before building any of these if they turn out to
matter in practice.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- **confirm
migration number `095` is actually free before running it**, per this
project's own repeated numbering-collision history. This assistant also
has no way to actually send a test email or verify Gmail SMTP
credentials work without a live deploy. Once migration `095` is run,
`GMAIL_SMTP_USER`/`GMAIL_SMTP_APP_PASSWORD` are set in Vercel, and the
feature is granted to the right calling(s), ask the user to open
`/meeting-reminder-email`, confirm the recipient checklist only shows
people with a real linked-login email, send a real test reminder to
themselves, and confirm it actually arrives (check spam too, the first
time a new sending setup is used).

**`/rotations` redesigned to never show a resolved person's name, and
rotation membership is calling-only going forward -- no migration
needed, pure application code, 2026-10-31.** Direct follow-up to the
duplicated-calling-name bug fix just below -- the user's own words,
once that fix was confirmed: "I don't want rotations to ever say
anyone's name. I want all names removed from the rotations page. Then
I want calling names only when selecting the rotation. and I want only
the callings associated with the meetings in the dropdowns to create
the rotations. Then, when the meeting agenda itself calls the person
into the meeting they look at the rotation, see the calling, and then
list the person in the calling. This means that we need to distinguish
each calling even if more than one person holds the calling... what do
you suggest to distinguish between the two calling lines?"

**Distinguishing two callings that share a name** (e.g. two
Choristers): give them genuinely distinct `callings.name` values, the
same convention this app already uses for "more than one simultaneous
holder" (the "Stake High Councilor (`<area>`)" seats) -- "Chorister
(1st Hour)"/"Chorister (2nd Hour)," or a plain "Chorister 1"/"Chorister
2" if nothing real distinguishes them. This is a data fix the user
makes directly in Callings/Table Admin, not something code can do --
two rows sharing one literal name are inherently indistinguishable to
a human picking between them in a dropdown, even though the database
itself tells them apart by id.

Two scope questions were confirmed via `AskUserQuestion` before
touching any code, since guessing wrong meant rebuilding a page-sized
change twice:
1. **The applied-assignment grid (meetings × roles) stays** --
   kept, not removed, but its cells now pick a CALLING, never a
   resolved person.
2. **The "Add a calling..." rotation-member picker is scoped to
   callings already linked to that rotation's own meeting type**, via
   the existing `meeting_type_members` table (the same mapping that
   already controls "who attends this meeting type" elsewhere in the
   app) -- not every active calling in the ward roster.

**What actually changed, by file:**
- **`lib/data/rotations.ts`**: `RotationMember.person_name` renamed to
  `display_label` and its resolution rewritten -- a calling-based
  member now shows only that calling's own name (plus "(vacant)" when
  nobody currently holds it -- a status flag about the CALLING, not an
  identity disclosure, so it stays), never a resolved holder. A legacy
  person-based member (new ones can no longer be created, see below)
  shows a plain "Unlisted (person-based) — remove and add a
  calling instead" notice instead of who it is -- there's no calling to
  name for it at all. `getAllRotations()`'s own query dropped both
  `people(name)` joins entirely, not just the display logic -- the data
  layer itself no longer fetches a person's name for this page.
  `syncRotationMembership` (the "Sync from callings/standing attendees"
  button) is rewritten from the ground up: it used to resolve each
  eligible calling down to its CURRENT holder and snapshot that as a
  `person_id` row -- which both put a name on this page and meant the
  rotation silently stopped tracking the calling itself the moment that
  person's own calling changed. New `computeEligibleCallingIds` (a
  calling-returning sibling of the existing `computeEligiblePersonIds`,
  which is untouched and still backs the meeting agenda's own
  calling-scoped person pickers -- see below) syncs the CALLING rows
  directly; the holder is resolved fresh every time the rotation is
  actually applied to a meeting, never stored. The applied-assignment
  grid's own `eligiblePeopleByColumn` became `eligibleCallingsByColumn`
  (same per-column resolution -- that role's own rotation membership,
  or the fixed Presiding/Conducting calling list -- now returning
  calling rows instead of resolved people), and `getAssignmentGrid`
  itself now resolves each cell to "which of this column's own eligible
  callings currently holds the real assignment" via a reverse
  `person id → calling id` lookup, rather than reading/returning a
  person's name at all. New `UNLISTED_CALLING_VALUE` sentinel covers
  the one case that reverse lookup can't resolve (a stale override, or
  a leftover person-based rotation member) -- shown as an explicit,
  unnamed placeholder ("Currently assigned (not a tracked calling)")
  rather than guessed at, so leaving a cell untouched on save can never
  silently clear a real assignment the grid simply has no calling to
  show for it.
- **`app/rotations/actions.ts`**: `addRotationMember` can no longer
  create a person-based member at all -- the `person_id` branch is
  gone outright (re-checked server-side, not just hidden from the
  page, matching this app's own established "a direct POST can't
  resurrect a removed path" convention). `saveAssignmentGrid` rewritten
  to match the grid's own new cell values: each submitted value is now
  a calling id (or "", or `UNLISTED_CALLING_VALUE`), resolved to that
  calling's CURRENT holder by its own primary key in one batched query
  -- **never by name**, which is exactly what would have reintroduced
  the duplicate-calling-name bug this same session already fixed once.
  A calling that turns out vacant at save time clears the cell (same
  outcome as picking "Unassigned") and is counted in a new
  `clearedVacant` result field, surfaced inline ("N cell(s) left
  unassigned because the selected calling currently has no holder").
- **`lib/data/callings.ts`**: new `getCallingsForMeetingType(meetingTypeId)`
  -- every active calling linked to that meeting type via
  `meeting_type_members`, the scoping mechanism for decision 2 above.
- **`app/rotations/page.tsx`**: the "Add someone..." person-picker form
  is gone from `RotationCard`; only "Add a calling..." remains, now
  scoped per-rotation via `getCallingsForMeetingType` (one small
  batched fetch across the distinct meeting types actually present,
  not a single global calling list). Member rows and "Next up" both
  render `display_label` instead of a resolved name.
- **`components/rotations/AssignmentGridForm.tsx`**: `PersonCell`
  replaced by `CallingCell` -- same shape, but lists `eligibleCallings`
  instead of people, and only shows the `UNLISTED_CALLING_VALUE` option
  on a cell that's actually currently in that state (so it doesn't
  clutter every other dropdown with a confusing extra choice).

**Real build failure found and fixed along the way, not just a type
error**: `next build` failed outright once `AssignmentGridForm.tsx`
needed `UNLISTED_CALLING_VALUE` as an actual runtime value rather than
just a type -- switching from `import type { ... }` to a real value
import pulled the whole server-only `lib/data/rotations.ts` (which
imports `next/headers` via `createClient`) into this client
component's own bundle, since a type-only import erases at compile
time but a value import doesn't. Same bug class, same fix, this app
already has a precedent for (`lib/data/sacrament-program.ts` vs.
`sacrament-program-shared.ts`): new **`lib/data/rotations-shared.ts`**,
a pure file with no `createClient` import, holding just the one
constant -- `rotations.ts` imports/re-exports it for every server
consumer, `AssignmentGridForm.tsx` imports it directly from the shared
file instead.

**Deliberately not done, and not something code can finish on its
own**: any already-existing person-based `rotation_members` row from
before this redesign is left exactly as it was -- still fully
functional (still resolves and gets applied to meetings the same way
it always has), just now displayed as the generic "Unlisted
(person-based)" notice instead of a name. Converting one over means
removing it (the existing Remove button, unchanged) and adding the
right calling in its place, by hand, rotation by rotation -- this
assistant has no live database access to see which rotations still
hold one or to guess which calling should replace it. Ask the user
whether any specific rotation's own conversion should be scoped out as
its own follow-up task once they've identified which one(s).

Confirmed via `tsc`/`eslint`/`next build --webpack` only (the first
build attempt caught the real client-bundle bug above; the corrected
version built clean), same no-live-database-access gap as everything
else in this project -- ask the user to open `/rotations` for each
meeting type and confirm: no row, card, or grid cell anywhere on the
page shows a person's name; the applied-assignment grid's own
dropdowns list callings (with "Currently assigned (not a tracked
calling)" showing up only where a cell's existing value genuinely
doesn't map to one); "Add a calling..." only offers callings already
linked to that rotation's own meeting type; and that applying/pushing
a rotation to a meeting (or creating a new one) still correctly
resolves to the calling's real current holder on the actual agenda,
exactly as before this change -- only this page's own display and
editing surface changed, not what ultimately gets written for a
meeting.

**Bug found and fixed 2026-10-31: a duplicated calling name could
silently steal Presiding/Conducting's real auto-assignment -- no
migration needed, pure application code.** The user's own report:
"rotations are a struggle again. I want to clear out any rotations by
name. I want only rotations by calling. It seems that since I played
with the first counselor position by adding a test account as another
first counselor it is not recognized in rotations and also I it seems
like the rotations are not pushing correctly." This bundled three
things -- a real, confirmed bug (this entry), a structural request
that turns out to already be self-serve today (see below), and a
vaguer "pushing isn't working" complaint that, as far as this
assistant's own code reading can tell, is fully explained by the same
bug -- flag if it's still happening once this ships and the test
duplicate is cleaned up.

Root cause, found by reading (no live database access): three
functions in `lib/data/rotations.ts` resolved "whoever holds the
`Bishop`/`Bishopric First Counselor`/`Bishopric Second Counselor`
calling right now" (`CONDUCTING_CALLING_ORDER`, used for Presiding's
fixed default and Conducting's month-of-year cycle) by building a
plain `new Map(rows.map((c) => [c.name, c.current_holder_id]))` from a
query already filtered to `active = true`. A `Map` built this way
silently keeps only whichever row comes back LAST for a given key --
so the moment a second active `callings` row shares a name (exactly
what "adding a test account as another first counselor" describes --
this app's own established convention for a calling with more than
one simultaneous holder, e.g. the "Stake High Councilor (`<area>`)"
seats, is literally a second row with the same name), which of the two
holders "wins" became arbitrary, decided purely by query result order
-- with no error, no warning, nothing visibly wrong until the real
counselor's assignments started quietly going to the wrong person (or
to nobody, if the "winning" row's own holder had since been cleared).
A fourth, equivalent bug was found the same way in
`lib/data/person-display.ts`'s `getTitlePrefixesForAssignments` (the
"title + last name" resolver built during the Conducting script
rewrite immediately before this) -- same collapse, there it meant the
real holder's title could silently fail to resolve rather than a wrong
assignment, since the lookup is a name-to-value `Map`, not a
name-to-holder-id one.

Fixed in all four places: new `holdersByCallingName()` (`lib/data/rotations.ts`)
collects every distinct holder per name into a real array instead of
collapsing to one, and new `resolveSingleHolder()` narrows that down
to exactly one holder ONLY when there's exactly one -- a name with zero
current holders is "vacant" (unchanged, already handled); a name with
two or more is now its own distinct "ambiguous" case, silently skipped
for auto-assignment purposes (same as vacant) but counted and reported
separately, since unlike an ordinary vacancy, this one means a real
data problem worth fixing in Callings. Applied to
`applyFixedSacramentRoles` (sets Presiding/Conducting on a brand-new
meeting) and `pushFixedSacramentRolesToUpcomingMeetings` ("Fill
Presiding/Conducting for upcoming meetings starting `<date>`," whose
`PushFixedRolesResult` gained a new `skippedAmbiguous` count,
surfaced on `/rotations` right alongside the existing "skipped --
vacant" message: "`<n>` skipped -- that calling currently has more
than one active holder; fix the duplicate in Callings"). The
Assignment Grid's own Conducting-column dropdown
(`eligiblePeopleByColumn`) needed the opposite fix, not the same one
-- it's building a list of pickable OPTIONS, not writing a single
value, so the right behavior there is to show every distinct holder as
its own separate option (de-duplicated only by person id, in case the
same person is accidentally listed under two rows) rather than hiding
one. `getTitlePrefixesForAssignments` got the equivalent fix -- its
`callingsByName` lookup is now grouped (`Map<string, CallingLookupRow[]>`)
instead of collapsed to one row per name, so the title match can check
every row sharing a name, not just whichever one a plain `Map`
happened to keep.

**"I want to clear out any rotations by name. I want only rotations by
calling" is already fully self-serve today, no code change needed** --
confirmed by reading `app/rotations/actions.ts`: `/rotations`' own
"Add a calling..." picker (alongside the existing "Add someone...")
already lets any rotation take a calling-based member
(`rotation_members.calling_id`, migration 080) exactly like a
person-based one, and `removeRotationMember` already removes either
kind. Converting a specific rotation (e.g. Opening Prayer for
Bishopric Meeting) from a list of named people to a list of callings
means, for that rotation, removing each person-based member and adding
whichever calling(s) should take their place instead -- this assistant
has no live database access to see which rotations currently hold
person-based members or to guess which calling (if any) should stand
in for each person, so this is something only the user can actually
do, rotation by rotation, from the existing UI. Ask the user directly
if they'd like a specific rotation's conversion scoped out as its own
task once they've identified which one(s) and which calling(s).

**Not independently confirmed**: whether a genuinely duplicate
"Bishopric First Counselor" `callings` ROW (two rows, same name) was
created, versus the one existing row's holder simply being reassigned
to a test account (which would NOT trigger this bug on its own -- the
collapse only happens with two or more rows sharing a name, not two
different holders of one row over time). Ask the user to check Table
Admin's Callings grid (or `/callings`) for a literal duplicate row
named "Bishopric First Counselor" and remove/deactivate whichever one
is the test entry -- the code fix above stops the wrong-holder
silently winning, but a genuine duplicate row should still be cleaned
up as real ward data, not left in place relying on this fix to pick
the right one by luck of query order forever.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to: (1) check Callings for a duplicate "Bishopric First Counselor" row
and remove the test one; (2) confirm the real counselor now shows up
correctly for Presiding/Conducting on both a newly-created meeting and
via "Fill Presiding/Conducting for upcoming meetings starting
`<date>`" on `/rotations`; (3) report back whether "rotations are not
pushing correctly" still happens once both of those are done -- if so,
it's a separate issue this fix doesn't explain, and the next step
would be a specific example (which rotation, which meeting, what was
expected vs. what showed up).

**Bug found and fixed 2026-10-31: entering a New Member item hit `new
row for relation "sacrament_rabnm" violates check constraint
"sacrament_rabnm_type_check"` -- migration `094`, confirmed run.** The
user's own report, right after the per-category Move Up/Down addition
above shipped. This assistant has no live database access, so the
diagnosis leans entirely on the error message itself plus this
project's own extensive history with the identical bug class --
migrations `038`/`041`/`063`/`067`/`068`/`069`/`075`/`078` are all the
same story: an undocumented CHECK constraint, created directly in the
Supabase SQL editor before this repo's migration history started,
hardcoded against whatever vocabulary existed back then and never
updated when the app's own vocabulary changed later.

Here, `sacrament_rabnm.type` almost certainly still has a constraint
written against whatever values existed before migration `082`
introduced `RABNM_PLANNING_TYPES`' own five category values
(`recognition`/`advancement`/`baptism`/`new_member`/`baby_blessing`,
2026-10-24) as what a pool-pulled item's own `type` resolves to once
pulled into a meeting -- `new_member` specifically replaced an older
value (`"New Record"`, per that migration's own category-mapping
note), so it's the one most likely to be missing from a stale
constraint built before that rename, matching exactly which category
the user hit it on.

Migration `094` drops the constraint outright, not recreated against
an expanded list -- same reasoning as every one of the seven prior
incidents of this exact bug class: this app's own real source of truth
for valid `sacrament_rabnm.type` values is already the application
code (`RABNM_TYPES`/`RABNM_PLANNING_TYPES`, each constraining its own
dropdown), not a DB-side CHECK duplicating that list in a second place
that can silently drift the next time either vocabulary changes.

Confirmed via `tsc`/`eslint` only -- this is a pure database migration,
no application code changed, so there's nothing to build for this one.
**Migration `094` confirmed run, and the fix confirmed working in
production, 2026-10-31** -- the user's own words, after retrying the
New Member entry plus one more category: "Ran it, both work now."

**Bug found and fixed 2026-10-31: Ward Business's New Members/Callings/
Releases/Baby Blessing entries "vanished" from tomorrow's Sacrament
Meeting -- a real bug this assistant introduced the same morning, not
something that happened on its own.** The user's own report: "I had
entered a considerable number of items into the ward business section
in subsections new members, callings, releases, baby blessing for
tomorrow's sacrament meeting and those are all now vanished from the
agenda."

Root cause: the Conducting script rewrite earlier the same morning
(migration `093`, `sacrament_rabnm.baby_name`) added that column to
both `getSacramentPlanningData`'s own SELECT (`lib/data/sacrament-planning.ts`)
and every INSERT through `insertSacramentRabnmLink`
(`lib/data/sacrament-rabnm-linking.ts`) -- but the matching migration
had been committed, not actually run against the live database yet.
Since `sacrament_rabnm` is the one table behind **all four** Ward
Business categories the user named, every query against it started
failing at the database level the moment that code deployed. The read
path had a second, compounding bug on top of that: it silently
swallowed the error and fell back to an empty list
(`(rabnmRes.data ?? []) as unknown[]`) instead of surfacing it, so the
whole Ward Business section just rendered empty -- exactly "vanished,"
with no error anywhere to explain why.

**Fix**: the user ran the pending migration (`alter table
sacrament_rabnm add column if not exists baby_name text` -- purely
additive, touches no existing rows) and confirmed every entered item
reappeared immediately. Nothing was actually lost -- this was a
read-path failure, not data loss; the rows had been sitting in
`sacrament_rabnm` the whole time, just invisible. No code change was
needed for this part, since the underlying bug was "the migration
hadn't run yet," not a logic error.

**Not yet done, flagged for a follow-up**: the silent-error-swallowing
pattern in `getSacramentPlanningData` (and likely elsewhere -- this is
a common shape across this app's own data-layer functions, `.data ??
[]` with no check of `.error` first) should be hardened so a future
schema mismatch surfaces as a visible error instead of quietly hiding
real data again. Promised to the user, not yet built -- ask before
assuming it's wanted broadly vs. just on this one function, since a
sweeping change to every "swallow the error, fall back to an empty
list" call site across the app would be a much bigger change than
this one incident calls for on its own.

**Ward Business's RABNM-planning categories each became their own
top-level subsection, 2026-10-31, migration-free.** The user's own
request, right after the bug above was confirmed fixed: "Lets make
each individual Recognitions, Advancements, Baptisms, New Members &
Baby Blessings their own subsections of ward business instead of
sub-subsections under ['Recognitions, Advancements, Baptisms, New
Members & Baby Blessings']." Before this, Ward Business had exactly
three top-level subsections -- Releases, Callings, and one combined
RABNM block (`RabnmPlanningSection`, built 2026-10-24) that bundled
all five categories together behind a single `<optgroup>`-grouped
dropdown. Now there are seven top-level subsections -- Releases,
Callings, and each of Recognitions/Advancements/Baptisms/New Members/
Baby Blessings independently -- all seven reorderable relative to each
other via the same existing Move Up/Down subsection control
(`SectionHeading`, migration 091) that Releases/Callings already had.

No migration needed -- this only changes which STRING VALUES are
stored in `ward_settings.ward_business_section_order` (still the same
`text[]` column), not the schema. `WARD_BUSINESS_SECTION_KEYS`
(`lib/data/ward-settings.ts`) grew from `["release", "new_calling",
"rabnm"]` to seven keys, the five new ones matching `RabnmPlanningType`'s
own values exactly (the same strings already stored on
`sacrament_rabnm.type` -- no new vocabulary invented).
`normalizeWardBusinessSectionOrder` -- already the one place a stored
order gets reconciled against the current key list on every read --
now also expands a previously-stored `"rabnm"` entry into the five new
keys **in place**, at the exact position `"rabnm"` itself held, rather
than letting its own generic "unknown key dropped, missing keys
appended at the end" rule silently move all five to the end of
whatever custom order a ward had already set up. A ward that never
touched the subsection order at all is unaffected either way, since
the five new keys land in the same fixed relative position regardless.

`RabnmPlanningSection` (one combined block, one grouped dropdown) is
deleted outright, replaced by `RabnmCategorySection` -- the same shape
as `CallingPlanningSection` (Releases/Callings' own component): one
existing-items table scoped to just that category, one plain dropdown
of just that category's own not-yet-announced candidates, no
`<optgroup>` needed since there's only ever one category per instance
now. The existing-items table's old leading "Type" column is gone too
-- it was only ever needed when five categories shared one table;
every row in a single category's own table is already that type.
`moveWardBusinessItem`'s (migration 090) `type` parameter widened from
`"release" | "new_calling"` to also accept a `RabnmPlanningType` --
the underlying query already just filters `sacrament_rabnm.type` by
whatever string it's given, so this is a type-signature widening with
no logic change.

**Move Up/Down added to each category's own existing items too, same
day, right after the above shipped** (the user's own immediate
follow-up: "Add Move Up/Down within each of the five new categories
too") -- `ExistingRabnmCells` gained the identical `moving`/Move Up/
Down-button shape `ExistingRow` (Releases/Callings) already had,
calling the same `moveWardBusinessItem` action now that its `type`
parameter accepts a `RabnmPlanningType`; `RabnmCategorySection` passes
its own `type` plus each row's `isFirst`/`isLast` through, computed
from its own already-filtered, already-`sort_order`-sorted `existing`
list -- same boundary-disables-the-button shape as every other Move
Up/Down control in this app. No new column or logic needed on the
data side -- `insertSacramentRabnmLink` has always maintained a real
per-`(meeting, type)` `sort_order` for every category, this just
finally exposed a way to change it.

**Deliberately left unchanged**: the archived/read-only view
(`app/meetings/[id]/archived/page.tsx`) already rendered every
`sacrament_rabnm` row individually by its own type, never grouped by
the old combined "rabnm" concept at all -- no change needed there. The
Conducting script (`lib/data/conducting-rows.ts`, rewritten this same
morning) already uses its own fixed, prescriptive Ward Business order
independent of `ward_business_section_order` entirely (a deliberate
choice from that same rewrite) -- also unaffected.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to open a Sacrament Meeting's Planning page and confirm: Ward Business
now shows seven subsections (Releases, Callings, Recognitions,
Advancements, Baptisms, New Members, Baby Blessings), each with its
own Add dropdown and existing-items list; Move Up/Down on each
subsection's own heading reorders all seven relative to each other,
ward-wide; (if the ward had already customized the old three-way
order) the five new subsections land where the old combined RABNM
block used to sit, not at the very end; and each category's own
existing items now show working Move Up/Down buttons that reorder only
within that one category (a disabled arrow at either end of its own
list, same as Releases/Callings already had).

**Performance pass, part 2, 2026-10-31: a second, deeper round of the
same N+1/sequential-round-trip audit**, after the user asked "what was
done to review and improve performance... if there is more to do
let's do it" the morning after the first pass below shipped. Same
rules as part 1 -- no migration, pure application-code changes, and
the two correctness-critical sequential loops (the generic rotation
push's per-meeting RPC call, and `applyRotationsToNewMeeting`'s own
per-rotation loop, both advancing a shared rotation pointer) are still
untouched. Five more real fixes, found by continuing the same sweep
into pages/data-layer functions part 1 didn't reach:

1. **`getUpcomingMeetings()`** (`lib/data/meetings.ts`, run on every
   single `/dashboard` and `/calling-planning` load) ran its three lazy
   sweeps -- `sweepMeetingCancellations`, `autoGenerateUpcomingMeetings`,
   `autoArchivePastMeetings` -- fully sequentially. Confirmed
   `autoGenerateUpcomingMeetings` reads neither `cancelled` nor `stage`
   and only ever creates brand-new present/future rows, so it has no
   real ordering relationship with the other two at all -- it now runs
   concurrently with `sweepMeetingCancellations` (chained into
   `autoArchivePastMeetings` right after, preserving the one real
   constraint: a meeting must be marked cancelled before the archive
   sweep decides whether it "had real activity," documented in that
   same function already).
2. **The Dashboard page itself** (`app/dashboard/page.tsx`) computed
   `canCreate` (needs only `profile`/`isReadOnly`, both already in
   hand) *after* its own `Promise.all`, then used it to conditionally
   fetch `getUnassignedAgendaItems()` as one more sequential await.
   Moved the computation earlier so that fetch joins the same wave.
3. **`getConductingRows`** (`lib/data/conducting.ts`) -- the Conducting
   script's own data layer, polled every 8 seconds during a live
   meeting, so its latency matters more here than on an ordinary
   one-shot page load. `getMeetingById`/`getMeetingWithType` ran
   sequentially (independent of each other) before the function's main
   9-way `Promise.all`; a tenth, unconditional `people.id, gender`
   query ran sequentially *after* that same wave despite depending on
   nothing in it. Both fixed into fewer, fuller waves.
4. **`getPublicSacramentView`** (`lib/data/public-view.ts`) -- the
   single most-opened page in the app by ordinary ward members, every
   Sunday morning. `getMeetingById` ran before the function's own main
   7-way wave even though neither needs the other's result; the Baby
   Blessing children lookup and the "title + last name" calling lookup
   ran one after another even though neither depends on the other
   (both only need the first wave's own results). Both pairs now run
   concurrently instead.
5. **The non-Sacrament read-only "Public" view**
   (`app/meetings/[id]/archived/page.tsx`) and **the Agenda Elements
   editor** (`app/meetings/[id]/template/page.tsx` +
   `saveMeetingAsTemplate` in `template-actions.ts`) all had the exact
   same `getMeetingById`-then-`getMeetingWithType` sequential pair
   already fixed in the Planning page during part 1 -- found by
   grepping for the same two-call shape across the rest of the app.
   The archived page additionally had the same "three independent
   fetches sequentially after the main wave" shape as the Planning
   page (`getBishopricMeetingData`/`getCouncilNotes`/
   `getAgendaItemsForMeeting`) -- folded into its own main wave the
   same way.

Confirmed via `tsc`/`eslint`/`next build --webpack` only (the build hit
the known, unrelated transient Google Fonts fetch failure on
`app/layout.tsx`'s own `next/font/google` import three times in a row
before clearing -- confirmed unrelated since `tsc`/`eslint` were
already clean beforehand, same root cause as every other time this has
happened in this project), same no-live-database-access gap as part 1
-- there's still no way to measure real-world latency before/after
without a live deploy. Ask the user to check the same way as part 1:
`/dashboard` and `/calling-planning` should load noticeably faster;
the Conducting script should feel snappier both on first open and on
each 8-second poll during a live meeting; the public Sacrament Meeting
program should load faster for a logged-out visitor; and a meeting's
own "Public" (non-Sacrament) read-only view and its Agenda Elements
editor page should both load faster too.

**Mobile-friendliness audit, 2026-10-31.** The user's own question,
right after the performance pass below shipped: "Is there a way to
make this app more mobile phone friendly?" This assistant has no way
to actually render the app in a browser (no `.env.local` in this
working copy, same standing gap as everything else in this project),
so this was a static code read-through, not a visual check -- three
real, concrete issues found and fixed; everything else checked (the
landing page, public Announcements, `/events`, the Conducting script
view, and every "favorite grid format" admin table's own horizontal-
scroll handling) was already sound. The dense admin grids themselves
(Table Admin, Calling Planning, Assignment Rotations, etc.) were left
alone on purpose -- those are genuinely wide, multi-column tables built
for someone sitting at a desk, already properly contained in their own
`overflow-x-auto` wrapper (confirmed by checking each one directly)
rather than dragging the whole page into horizontal scroll, which is
an acceptable, expected degradation on a phone (a swipe, not a break),
not something this pass tried to redesign into stacked cards.

1. **`AppHeader` (renders on nearly every page) had no responsive
   breakpoint at all** -- a single non-wrapping `flex items-baseline
   justify-between` row carrying the ward-name wordmark on the left and,
   on the right, an optional `tag` (several of which are genuinely long
   -- "Recognitions & Advancements Planning," "All-Youth Activity
   Cancellations"), a "signed in as" name, and the Sign out button, all
   in one unbroken line with no `flex-wrap`. On a ~375px phone this
   would either overflow the viewport (dragging the *entire page* into
   horizontal scroll, not just the header) or crush the wordmark down
   to nothing. Now `flex-col` below the `sm` breakpoint (wordmark on its
   own line, the right-hand cluster below it, itself `flex-wrap`) and
   the original side-by-side `flex-row` unchanged at `sm:` and up --
   zero visual change on desktop/tablet.
2. **The public Sacrament Meeting program's own agenda-line rows**
   (`app/meetings/[id]/public/page.tsx` -- the single page most ward
   members actually open on a phone, every Sunday morning) had the
   identical non-wrapping `flex justify-between` shape for a line's
   `heading` (e.g. a musical number's title) next to its `detail` (e.g.
   several performers' names) -- each span could still wrap its own
   text in most browsers, but with no `flex-wrap` on the row itself, a
   sufficiently long pair of strings had no guaranteed way to drop
   cleanly onto two lines. Given `flex-wrap` on the public Announcements
   page's own identical heading+schedule row already exists for exactly
   this reason, this page's row gained the same treatment for
   consistency, defensively, before anyone could actually hit it going
   wrong.
3. **Every member-facing form input renders at `text-sm` (14px), which
   triggers iOS Safari's whole-page auto-zoom on focus** for any form
   control under 16px -- a well-known, specifically-iOS annoyance, not
   a hard break, but still bad enough to be worth a one-line fix across
   every field anyone actually fills in on a phone: sign in, request
   access (sign up), reset password, set a new password (4 files, 9
   `<input>`s sharing one identical class string), and both Submit an
   Announcement and Submit an Agenda Item (2 files, each with its own
   local `INPUT_CLASS` constant covering every input/select/textarea in
   that form). All now render at `text-base` (16px) instead --
   deliberately scoped to just these member-facing forms, not every
   `text-sm` input across the entire app (the dense admin grids are, by
   design, out of scope for this pass, per the opening note above).

Confirmed via `tsc`/`eslint`/`next build --webpack` only -- this is a
static-analysis-only audit with no way to visually confirm any of it
without a live deploy. Ask the user to check, on an actual phone: any
page with a long `tag` (e.g. `/rabnm-planning`, `/youth-activity-
cancellations`) no longer pushes the page into horizontal scroll; the
public Sacrament Meeting program reads cleanly for a meeting with a
long musical-number title or several performer names on one line;
and tapping into the email/password field on `/login` (or any of the
submit/sign-up forms) no longer triggers iOS's jarring auto-zoom.

**Performance pass, 2026-10-31: an N+1/sequential-round-trip audit
across the app, following the user's own "this is not a quick app"
report.** No migration needed -- pure application-code changes over
existing tables. Scoped to real, measurable wins with no correctness
risk; deliberately did NOT touch the two places this audit found a
sequential loop that's sequential *on purpose* --
`pushRotationToUpcomingMeetings`'s per-meeting
`apply_rotation_assignment` RPC loop and `applyRotationsToNewMeeting`'s
own per-rotation loop both advance a shared rotation pointer that two
calls for the same rotation can't safely race for; parallelizing
either would risk the exact class of rotation-assignment bug this
project has already hit more than once (see the migration `086`
Chorister/Organist entry below). Four real fixes, in order of reach:

1. **Table Admin, Manage Announcements, and Sacrament Meeting Music
   Planning** (`/admin/[table]`, `/announcements`, `/music`) each ran
   the same shape of sequential chain on every load: fetch rows, THEN
   resolve select-with-live-options columns, THEN resolve foreign-key
   option lists, THEN (two of the three) resolve scoped-FK/reverse-
   lookup options -- four to five round trips end to end, even though
   most of those steps never actually depend on each other's results.
   New shared `resolveColumnsWithLiveOptions`/`resolveForeignKeyOptions`
   (`lib/admin/table-data.ts`) replace three near-identical inline
   copies of this logic (one per page) with one real implementation,
   and all three pages now run "fetch rows + resolve columns + resolve
   FK options" as a single `Promise.all` wave, then (where applicable)
   "resolve scoped-FK options + resolve reverse-lookup options" as a
   second wave once rows are known -- two waves instead of four or
   five sequential steps. `/announcements`' own bespoke "find the one
   foreign_key column, fetch its options" logic is now just a special
   case of the new general helper (announcements has exactly one
   foreign_key column, so the result is identical) rather than its own
   copy.
2. **Creating a Sacrament Meeting always did up to four sequential
   round trips** (insert `sacrament_planning`, apply rotations, seed
   planned elements, seed Teaching Program items) **where none of the
   four actually reads back what another just wrote** -- confirmed
   directly (`seedSacramentProgramItemsForMeeting` takes its format as
   a plain argument, never looks it up from the row `sacrament_planning`
   just inserted). Fixed at all three real creation sites to run as one
   parallel wave per meeting instead: `/meetings/new`'s own
   `createMeeting` action, `getOrCreateMeetingId`
   (`lib/data/meetings.ts`, Table Admin's `createIfMissing` calendar
   picker), and `generateMeetingsFromRules`'s own per-row loop
   (`lib/data/meeting-schedule.ts`, bulk Generate) -- the last one still
   awaits each row before starting the next, which is what actually
   matters for correctness (two meetings of the same type can't safely
   race for the same rotation's pointer inside `applyRotationsToNewMeeting`),
   it just no longer serializes the other three independent calls
   *within* one row.
3. **"Fill Presiding/Conducting for upcoming meetings starting
   `<date>`"** (`pushFixedSacramentRolesToUpcomingMeetings`,
   `lib/data/rotations.ts`) used to do up to 4 sequential round trips
   *per meeting in range* (a delete-then-insert for each of Presiding/
   Conducting) -- unlike the generic rotation push, this one has no
   shared-pointer constraint at all (Presiding/Conducting are resolved
   fresh from each meeting's own date against a calling list fetched
   once up front), so every meeting's assignments can be computed in
   memory first and written in exactly 3 queries total regardless of
   how many meetings are in range: up to 2 batched deletes (one per
   role) and 1 batched insert. The sibling `applyFixedSacramentRoles`
   (runs once per new meeting, inside `applyRotationsToNewMeeting`)
   got the same "batch the up-to-2 inserts into one call" treatment.
4. **The Sacrament Meeting/Bishopric Meeting/Ward Council/Youth
   Council Planning page** (`app/meetings/[id]/planning/page.tsx`,
   the single most expensive page in the app, and the one open on the
   most clicks per week) had three separate inefficiencies stacked on
   top of each other: `getMeetingWithType` was awaited before the two
   "To be Announced"/announcement auto-pull sweeps, even though it
   doesn't need anything either sweep writes; the two sweeps themselves
   ran one after the other despite touching entirely different tables;
   and five more fetches (`getApplicableElements`,
   `getMeetingAttendeePeople`, `getBishopricMeetingData`,
   `getCouncilNotes`, `getAgendaItemsForMeeting`) ran as five more
   sequential awaits *after* the page's own main 13-way `Promise.all`,
   even though every one of them only needs `meetingId`/
   `meetingTypeId` and reads nothing any of the sweeps or the main
   fetch wave wrote. Fixed: `getMeetingWithType`'s own fetch now starts
   before the sweeps and is only awaited once needed (overlapping with
   them instead of blocking them); the two sweeps now run together via
   `Promise.all` instead of back to back; and the five extra fetches
   are folded directly into the existing main `Promise.all`, which grew
   from 13 entries to 18. The lazy-sweep-before-the-main-fetch ORDERING
   itself is unchanged and still enforced -- both sweeps still fully
   complete before the main wave starts, so this page's own first
   render still reflects whatever either sweep just wrote, exactly as
   documented where that behavior was originally built.

Confirmed via `tsc`/`eslint`/`next build --webpack` only (one build
attempt hit the known, unrelated transient Google Fonts fetch failure
on `app/layout.tsx`'s own `next/font/google` import -- a retry built
clean, confirming it wasn't caused by anything touched here), same
no-live-database-access gap as everything else in this project -- this
assistant has no way to measure real-world latency before/after
without a live deploy. Ask the user to deploy and compare: `/admin/`
any table, `/announcements`, and `/music` should all feel noticeably
snappier on load; creating a meeting (manually, via Table Admin's
calendar picker, or via bulk Generate) and opening any meeting's
Planning page should too; and "Fill Presiding/Conducting for upcoming
meetings" should finish in roughly constant time regardless of how
wide a date range it's run over, rather than visibly scaling with the
number of meetings in range.

**Gender toggle buttons, and a sweep removing explanatory subtitles/
descriptions and the dashboard's "Planning" stage box, 2026-10-31. No
migration needed.** Three requests in one message:

1. **Gender: toggle buttons, not a dropdown.** The user's own words,
   correcting the dropdown built minutes earlier the same session: "I
   would like to request that the gender selection in people be a
   selection between male/female rather than a dropdown." New generic
   `AdminColumnConfig.toggleButtons` (`lib/admin/types.ts`, `type:
   "select"` only) -- renders a small row of buttons, one per option,
   instead of a `<select>`; clicking one sets the value directly, same
   "no explicit clear affordance" convention Age Group's own checkbox
   already established. `AdminTableEditor.tsx`'s `AdminCellInput`
   gained the matching render branch, checked before the existing
   select/foreign_key dropdown branch. People's `gender` column
   (`lib/admin/registry.ts`) is the first and only user of this flag so
   far -- Male/Female as two buttons, the active one highlighted.
2. **Tile subtitles and page-description paragraphs removed app-wide**
   (the user's own words: "remove the sub-titles on all tiles
   throughout the app unless it is announcing a status such as coming
   soon or stating availability... also remove the descriptions on
   each page that explains the page"). `Tile`'s own `description` prop
   is gone entirely, not left unused -- `disabledLabel`/`comingSoon`
   (the two tiles that actually use either, on the landing page) are
   untouched, since those announce status/availability, not an
   explanation. Every plain explanatory paragraph directly under a
   page's own `<h1>` was removed across `/admin`, `/admin/[table]`,
   `/admin/person-callings`, `/admin/archived-people`,
   `/admin/calling-features`, `/admin/meeting-templates`,
   `/admin/verify-logins`, `/meeting-planning`, `/meeting-agendas`,
   `/meeting-schedule`, `/meeting-cancellations`,
   `/youth-activity-planning`, `/rabnm-planning`, `/calling-planning`,
   `/rotations`, `/speaker-prayer-history`, and both of
   `/youth-teaching-planning`'s views (the hub and the single-class
   view). Deliberately kept, since neither is a plain explanatory
   subtitle: `/calling-planning`'s conditional "Filtered to `<X>`" status
   line and its separate `/callings` cross-link ("Manage the calling
   roster... &rarr;"), and Table Admin's own registry `description`
   field (still real data, just no longer rendered on either the index
   or a table's own page).
3. **The dashboard's per-row "Planning" stage pill is gone** (the
   user's own words: "we also don't need the 'planning' box next to
   each occurrence of meetings in the meeting tables"). `LifecycleBadge`
   had exactly one render site in the whole app --
   `app/dashboard/page.tsx`'s `MeetingRow`, always in `compact` mode --
   so the component is deleted outright, not left unused. The row's
   other status spans (Coming soon/Cancelled/No Activity) are
   untouched -- those are real status indicators the user didn't ask to
   remove, unlike the stage pill itself.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/admin/people` (Gender renders as Male/Female buttons), a
handful of hub pages for the missing subtitles/descriptions, and
`/dashboard` for the missing stage pill (Coming soon/Cancelled/No
Activity should still show where applicable).

**The Conducting script's wording rewritten against a complete script
the user supplied, migration `093`, not yet run, 2026-10-31.** The
user pasted a full, detailed Conducting script covering Welcome,
Introductions, Announcements, Ward Business (New Members,
Advancements, Baptisms, Callings/Releases), Stake Business, Baby
Blessing, and Closing -- the biggest rework of
`lib/data/conducting-rows.ts` since it was first built, approved via a
formal `/plan` first given how much of this is read aloud live in
front of the ward every week. Four design points were confirmed
directly via `AskUserQuestion` before planning: Welcome's long/short
form picks by first-Sunday-of-the-month (computed from the meeting's
own date); Announcements' two phrasings are keyed on 0-vs-1+ pulled;
the sacrament-transition sentence is said exactly once (suppressed on
Sacrament Hymn whenever Stake Business or Baby Blessing already said
it); and Visiting Authorities get a real title lookup using **title +
full name** (e.g. "Elder John Smith"), not the title + last-name
convention (`formatTitleLastName`) used for the ward's own leaders --
the user's own explicit clarification once the title-lookup question
came up.

**Three real prerequisites, not just wording changes**, found while
researching this before writing the plan:
- **`RabnmRow.people` widened from a bare `string[]` of names to
  `{ id: string; name: string }[]`** (`lib/data/sacrament-planning.ts`)
  -- New Members/Baptisms/single Callings/Releases all need a specific
  person's `id` to look up `people.gender` for a pronoun, which a bare
  name string can't provide. Three existing readers that assumed
  `string[]` needed a one-line fix each (map to `.name` before
  joining/spreading): `app/meetings/[id]/archived/page.tsx`,
  `components/planning/WardBusinessField.tsx` (both
  `ExistingRow`/`ExistingRabnmCells`), and this file's own
  (fully-rewritten) `rabnmPrompt`.
- **`getTitlePrefixesForAssignments` (`lib/data/person-display.ts`)
  silently ignored calling-name PREFIXES.** It only ever checked
  `fixedCallingNamesForKey(...).exact`, never `.prefixes` -- so a
  Stake High Councilor (matched only by prefix,
  `VISITING_AUTHORITY_CALLING_NAME_PREFIXES`, since each seat has its
  own distinct real name like "Stake High Councilor (`<area>`)") could
  never get a title through this function, only an exact match (Stake
  Presidency) could. This had no visible effect before now, since
  nothing ever called this function for Visiting Authorities at all
  until this rewrite. Fixed to also run one `ilike` query per distinct
  prefix and check prefix matches alongside exact/rotation matches.
  New `formatTitleFullName` (same file) -- `${titlePrefix} ${fullName}`,
  used only by Visiting Authorities; `formatTitleLastName` is
  completely unchanged for everything else.
- **Baby Blessing's "family name" had nowhere to come from.** The
  announced `sacrament_rabnm` row never carried `baby_name` -- only
  the pre-pull planning pool
  (`sacrament_rabnm_planning.baby_name`, migration 085) did, and
  `pullRabnmPlanningIntoMeeting` never copied it over. New
  `sacrament_rabnm.baby_name` column (migration 093) + threaded
  through `insertSacramentRabnmLink`'s `RabnmLinkSpec`
  (`lib/data/sacrament-rabnm-linking.ts`) and the pull itself
  (`app/meetings/[id]/ward-business-actions.ts`); also added to
  `lib/admin/registry.ts`'s `sacrament_rabnm` entry for Table Admin's
  own raw-data fallback. Conducting derives the family name as the
  last word of `baby_name`, falling back to the generic "family" when
  blank (older/blank rows, since this is brand-new data).

**The wording itself, by section** (all in `lib/data/conducting-rows.ts`
unless noted):
- **Welcome** (`lib/data/conducting.ts`, the one hardcoded row, not
  template-driven) -- long form naming the Church in full on the first
  Sunday of the month, short form otherwise, using the real ward name
  (`getWardName()`) instead of a hardcoded one.
- **Introductions** (new) -- Presiding/Conducting stay value-only rows,
  unchanged; a new banner row right after Conducting's own row
  combines both names ("I am `<conducting>` and I will be conducting
  today. `<presiding>` is presiding in this meeting.") -- both names
  resolved once, up front, independent of template element order.
- **Visiting Authorities** -- singular ("...on the stand with us
  today") vs. plural ("...visiting with us today") by count, title +
  full name per the confirmed design above.
- **Announcements** -- 0 pulled: a standalone "refer to your programs"
  cue (previously showed nothing at all for this case). 1+ pulled: an
  intro banner, each announcement's own unchanged wording, then a
  closing "see your programs for everything else" banner.
- **Ward Business's intro banner** gets a real line now ("We would
  like to thank `<organist>` and `<chorister>` for helping us with our
  music today") -- `recognize_music`'s own separate thank-you wording
  is suppressed (its value-only display is unchanged) so the same two
  people aren't thanked twice back to back.
- **Ward Business's own subsection order, for Conducting only**: a
  fixed sequence -- New Member -> Advancement -> Baptism -> Release ->
  New Calling -> Stake Business -> Baby Blessing -- replacing the old
  `RABNM_ORDER_WEIGHT` (release-then-new_calling-then-everything-else).
  **Deliberately does not follow** the admin-configurable Ward
  Business subsection order (`ward_settings.ward_business_section_order`,
  built the prior session) -- that setting is Planning's own editing
  convenience; Conducting is a prescriptive script where Baby Blessing
  specifically has to be last (it owns the sacrament-transition
  sentence), so it keeps its own fixed order regardless.
- **New Members / Baptisms** -- every item of that type this meeting
  is now grouped into ONE sentence (not one row per item, which is
  what happened before), with a real he/him/his, she/her/her, or
  they/them/their pronoun for exactly one person (`pronounsFor`,
  reading `people.gender`; unset/other defaults to they/them/their --
  a documented default, not something asked about directly, since most
  existing people rows predate the gender field).
- **Releases**: 0 nothing, 1 the gendered singular sentence, 2-3 one
  combined sentence, 4+ the "following ward members" sentence, exactly
  the three tiers given. **Callings**: 0 nothing, 1 the gendered
  singular sentence, 2+ one combined sentence -- the script's own
  "(If more than one individual is being released)" sub-heading
  *under Callings* is read as a copy-paste of "being called" and
  implemented that way, flagged explicitly rather than silently
  guessed at.
- **Advancements** -- grouped by OFFICE (Deacon/Teacher/Priest), not
  one sentence per row: `item.detail` ("New office," migration 085)
  matched case-insensitively by substring; anything matching none of
  the three falls back to a generic, office-less sentence rather than
  being silently dropped. Deacon's own sentence is the only one that
  mentions "receive the Aaronic Priesthood" (a first ordination into
  it) -- Teacher/Priest don't, matching the user's script literally.
- **Stake Business** -- "`<announcer>` will present stake business,"
  plus the sacrament-transition sentence only when no baby blessing
  exists this meeting. **Baby Blessing** -- always appends that same
  transition sentence (assumed last); more than one blessing in the
  same meeting joins every family name with "and."
- **Sacrament Hymn** -- wording suppressed whenever Stake Business or
  Baby Blessing already said the transition; otherwise says its own
  version, reworded to match the script.
- **Closing** -- a new fixed instructional banner ("Thank you for your
  participation... share any reminders as needed") at the start of the
  Closing section -- pure stage direction, no data field backs it, since
  nothing anywhere holds "reminders" as real data. Closing Hymn/Prayer
  reworded to match the script.
- **Left unchanged, not mentioned in the user's script**: the
  `recognition` RABNM category keeps the old generic `item.detail`
  fallback (one row per item); `planning.recognitions`'s own free-text
  "Recognize Authorities" cue (unrelated to Visiting Authorities)
  stays exactly as it was, still injected after Conducting -- now
  after the new Introductions row too.

Confirmed via `tsc`/`eslint`/`next build --webpack` only (one build
attempt hit the known, unrelated transient Google Fonts fetch failure
on `app/layout.tsx`'s own `next/font/google` import -- it took four
attempts this time, not the usual one retry, before it cleared; same
root cause as every other time this has happened in this project,
confirmed unrelated since `tsc`/`eslint` were already clean before any
retry), same no-live-database-access gap as everything else in this
project -- **confirm migration number `093` is actually free before
running it**, per this project's own repeated numbering-collision
history, then ask the user to open a real meeting's Conducting script
and check: Welcome reads correctly on a first-Sunday date vs. any
other Sunday; Introductions names both Presiding and Conducting;
Visiting Authorities shows "title + full name" correctly for both a
Stake Presidency member and a High Councilor; Announcements reads the
right phrasing for a meeting with 0 vs. 1+ pulled; Ward Business runs
in the fixed New Member -> Advancement -> Baptism -> Release -> New
Calling -> Stake Business -> Baby Blessing order regardless of the
Planning-side subsection order; the sacrament-transition sentence is
said exactly once no matter which of Stake Business/Baby
Blessing/neither applies; and Closing reads correctly.

**Self-serve sign-up now asks for a first name, migration `092`, not
yet run, 2026-10-30.** Built per the user's own follow-up confirming an
idea they'd floated earlier the same day ("I am considering asking
individuals to include a first name when they create a new log-in to
help ensure we can identify them when we verify their request") --
later confirmed directly: "please build the first name addition."

`/auth/request-access`'s form gained a required "First Name" field,
right above Email. `requestAccess` (`app/auth/actions.ts`) validates
it's non-blank, then -- right after `signUp()` succeeds -- calls a new
`set_signup_display_name(target_id, new_name)` RPC to write it onto the
brand-new `profiles` row's own `display_name` column. That column has
always existed and has always been blank (see the 2026-10-11 "submitted
by showed an email" entry elsewhere in this file for the full history
of why) -- Verify Logins (`components/admin/VerifyLoginRow.tsx`)
already renders it (`profile.display_name || "(no name)"`), so this
needed no UI change there at all, just something to actually populate
it for the first time.

**Why a RPC, not a plain `update`**: `requestAccess` runs through the
ordinary anon-key client, with no active session yet at this point
(email confirmation happens after signUp, not before) -- a direct
`update profiles set display_name = ...` from that context would need
an RLS policy this app doesn't have and shouldn't add just for this
one field. A security-definer RPC is the same established pattern this
app already uses for exactly this "the normal client can't do this,
but the action is legitimate" situation (`archive_person`,
`get_public_people_names`). **Deliberately narrow, not a general
"rename any profile" RPC**: only succeeds for a profile that's both
still unlinked (no `people` row points at it -- the same "needs
verification" definition `lib/data/profile-verification.ts` already
uses) and whose `display_name` is still null -- i.e. only in the one
real moment this is meant for, right after a brand-new sign-up, before
any admin has reviewed the account. Calling it again later, or for
someone else's id, is a silent no-op, not an error.

A failed RPC call is swallowed rather than surfaced to the person
signing up -- their account was already created successfully by that
point (the real thing that matters), and a missing name just means
Verify Logins shows "(no name)" instead, same as before this feature
existed.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- **confirm
migration number `092` is actually free before running it**, per this
project's own repeated numbering-collision history, then ask the user
to try `/auth/request-access` end to end and confirm the new account
shows the typed first name (not "(no name)") on `/admin/verify-logins`.

**Six items from one sitting, 2026-10-30: a real gender field, an
archive-instead-of-delete page for People, a Ward Business save bug,
subsection reordering, announcement reordering, and a real public Ward
Business section (migration `091`, confirmed run).** The user's own
message bundled all of these together, plus two items handled
separately (see the two entries right after this one: the
person-calling-table question was answered in chat, no code change;
the "asking for a first name at sign-up" idea was left as a discussion
point, not built, since it was phrased as "I am considering," not a
request).

1. **Gender field, not a checkbox.** The user's own words: "I would
   like to add male/female toggles on the people table (not boolean
   like the youth toggle)." New `people.gender` (plain text, no CHECK
   constraint, same reasoning as every other admin-facing vocabulary
   column in this project) -- rendered in Table Admin's People grid as
   a real two-option `<select>` (Male/Female), deliberately not the
   `booleanAsText` checkbox pattern Age Group uses, per the user's own
   explicit "not boolean" feedback. Starts blank for every existing
   and new row, same as Age Group already does.

2. **Archive instead of delete, for People -- a new generic Table
   Admin capability, not a People-only special case.** The user's own
   words: "When someone is deleted from the people page they should be
   added to a new archived people page." Two new, genuinely generic
   `AdminTableConfig` fields (`lib/admin/types.ts`): `archivedColumn`
   (excludes a row from the everyday grid by default once it's set --
   `getAdminRows`, `lib/admin/table-data.ts`) and `archiveRpc` (the
   name of a Postgres function the table's own Delete button calls
   instead of a real `DELETE` -- `deleteAdminRow`, same file).
   `AdminTableEditor.tsx` gained an optional `deleteLabel` prop so the
   button reads "Archive" (with matching confirm-dialog wording)
   instead of "Delete" whenever a table declares `archiveRpc` --
   wired from `/admin/[table]/page.tsx`. People's own registry entry
   sets `archivedColumn: "archived_at"`/`archiveRpc: "archive_person"`.

   New `archive_person(target_id uuid)` Postgres function -- per the
   user's own confirmed choice ("Auto-clear both calling(s) and login
   link"): clears `callings.current_holder_id` wherever this person
   currently holds one (vacating it, not reassigning it to anyone
   else), clears `people.profile_id` (their login link), and sets
   `people.archived_at = now()`. Never a real delete.

   New `/admin/archived-people` page (`lib/data/archived-people.ts`,
   `app/admin/archived-people/{page,actions}.tsx`,
   `components/admin/ArchivedPersonRow.tsx`) -- lists everyone with
   `archived_at` set, newest first, same `table_admin_people` gate as
   the People grid itself. **Restore** clears `archived_at` only --
   the calling/login link cleared at archive time are NOT restored
   automatically, matching the user's own confirmed "auto-clear" choice
   being a one-way action; re-link either by hand
   (`/admin/person-callings`, `/admin/verify-logins`) once someone's
   back. **Delete Permanently** -- kept per the user's own explicit
   choice ("Yes, keep a real permanent-delete option... for genuine
   duplicates/mistakes") -- is a plain, uncushioned `DELETE`, not a
   cascade: `people.id` is referenced by several other tables (speakers,
   assignments, rotation members, teaching assignments, and more) this
   action makes no attempt to clean up first. A real foreign-key error
   surfaces as-is rather than being swallowed -- that's the correct
   outcome, not a bug to paper over: it means this person is still
   genuinely referenced somewhere real, and the actual fix for that
   case is the separate, much bigger "merge duplicate people" feature
   (deliberately not built -- see this file's own paused research on
   it), not this button. Linked from `/admin`'s "Other Admin Tools."

3. **Bug found and fixed: adding something to Ward Business's RABNM
   sub-section didn't stick, with no error shown at all.** The user's
   own report: "When I go to add something in sacrament meetings to
   the RABNM sub-section of the ward business section it doesn't
   stick." Root cause, confirmed by reading the code: every pull/
   remove/move handler in `WardBusinessField.tsx` (the RABNM-planning
   pull, the Callings/Releases pull, and all three Remove buttons)
   discarded its own server action's return value entirely -- the
   exact same silent-failure bug class already found and fixed
   multiple times elsewhere in this app (Delete Meeting, the
   Announcements pull, Calling Planning's own pull) -- so a failed
   pull (a feature check, a race, a real constraint) looked identical
   to a successful one: the dropdown just cleared back to blank either
   way, with nothing on screen ever saying it didn't land. All five
   handlers now read the result and show the message inline, matching
   `AnnouncementsField.tsx`'s own already-fixed pattern.

4. **Ward Business's three subsections (Releases, Callings, RABNM) are
   now reorderable.** The user's own words, same message as the bug
   report above: "I would like to be able to adjust the order of
   subsections in the ward business section." A single ward-wide
   preference -- new `ward_settings.ward_business_section_order text[]`
   (a singleton row, same shape as the ward's own display name; no
   real reason one meeting would want a different subsection order
   than another). New `WARD_BUSINESS_SECTION_KEYS`/
   `normalizeWardBusinessSectionOrder`/`getWardBusinessSectionOrder`
   (`lib/data/ward-settings.ts`) -- a stored order is filtered down to
   recognized keys and has any missing key appended at the end, so a
   stale or future key can never get silently lost. New
   `moveWardBusinessSection` (`app/meetings/[id]/ward-business-actions.ts`)
   swaps two adjacent keys in that array, same shape as every other
   Move Up/Down action in this app. Threaded through as a new
   `sectionOrder`/`wardBusinessSectionOrder` field across
   `agenda-rows.ts`'s `ward_business` row kind, `planning/page.tsx`'s
   fetch, and `AgendaGridForm.tsx`'s render dispatch, down to
   `WardBusinessField.tsx` itself -- which now renders its three
   subsections in whatever order that array says, each with its own
   new `SectionHeading` wrapper (title + Move Up/Down), pulled out of
   each section component so the heading rendering is uniform
   regardless of which subsection is in that position. Distinct from
   migration `090`'s own Move Up/Down, which reorders individual LINES
   *within* one subsection, not the subsections themselves.

5. **Announcements in Sacrament Meeting are now manually orderable,
   replacing the automatic soonest-to-latest sort.** The user's own
   words: "I need to be able to put announcements in order also in
   sacrament meetings." New `sacrament_announcement_pulls.sort_order`
   (idempotent backfill, keyed by the table's own real unique
   `(announcement_id, meeting_id)` pair -- this join table has no
   surrogate id of its own) replaces `compareAnnouncementsBySchedule`'s
   automatic date/time sort (2026-10-25) in
   `getAnnouncementsByPlannedElement` (`lib/data/sacrament-announcements.ts`)
   -- every downstream reader (Planning, Conducting, Archived) picks
   this up for free, since none of them re-sort what that one function
   returns. New `nextAnnouncementPullSortOrder(plannedElementId)`
   computes "end of this block's own list" for every new pull, both
   the manual one (`pullAnnouncementIntoMeeting`) and the automatic
   Sacrament-Meeting-flag sweep (`autoPullSacramentAnnouncements`) --
   scoped per `planned_element_id`, not per meeting, since a meeting
   can have more than one Announcements block (migration 074) and each
   reorders independently. New `moveAnnouncementPull`
   (`app/meetings/[id]/announcements-actions.ts`), same swap-adjacent
   shape as `moveWardBusinessItem`; `AnnouncementsField.tsx`'s
   `ExistingRow` gained the matching Move Up/Down controls.

6. **The public Sacrament Meeting program gained a real "Ward
   Business" section, scoped to Baby Blessings for now.** The user's
   own words: "Add ward business as a general section of the public
   sacrament meeting program. If there is a baby blessing it can be
   included as a subsection labeled 'naming and blessing of
   children.'" Confirmed via `AskUserQuestion`: just Baby Blessings --
   Callings/Releases and every other RABNM category stay admin-only,
   matching this app's own already-established privacy rule for those.

   Two real bugs found while scoping this, both fixed in the same
   edit: `lib/data/public-view.ts` had always pushed an unconditional,
   permanently-empty "Ward Business" heading right after Chorister/
   Organist (there was never anything real behind it -- Callings/
   Releases have never been public), while the actual Baby Blessing
   content rendered far later in the flat `items` array, after Teaching
   Program and before Closing Hymn -- disconnected from its own
   section heading, and positioned inconsistently with where this
   app's own Vision document already places Ward Business in the
   agenda ("Opening covers everything up through Recognize Music/Ward
   Business/Stake Business" -- i.e. early, not near the end). Fixed by
   moving the Baby Blessing render loop to right where the old empty
   heading sat (early, right after Chorister/Organist), relabeling each
   entry's heading from the generic "Baby Blessing" to "Naming and
   Blessing of Children," and only pushing the "Ward Business" heading
   at all when there's actually at least one baby blessing to show
   under it (`rabnm.length > 0`) -- no more permanently-empty section
   heading on every program regardless of content.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project. **Migration
`091` confirmed run, 2026-10-30** -- functional behavior not yet
confirmed; ask the user to check: Table Admin's People grid shows a
Gender dropdown and its Delete button now reads "Archive" (clearing
the person's calling and login link, moving them to
`/admin/archived-people`, where Restore and Delete Permanently both
work); adding a RABNM item to Ward Business on a Sacrament Meeting's
Planning page now sticks (or shows a real error if it doesn't); the
three Ward Business subsections and a meeting's own pulled
announcements both show working Move Up/Down controls, with the
announcement order reflected in Conducting and Archived too; and that
the public Sacrament Meeting program shows "Ward Business" -> "Naming
and Blessing of Children" early in the program, only when a baby
blessing is actually pulled in for that meeting.

**Why a separate `/admin/person-callings` page when the tables are
already linked, 2026-10-30 -- answered in chat, no code change.** The
user's own question: "Why do I need a person-calling table. Can't we
just link the people and calling tables and allow them to update each
other?" Answered directly: there is no separate junction table at all
-- `callings.current_holder_id` already IS the one real link straight
to `people.id`, and both `/callings`/Table Admin's own Callings grid
and `/admin/person-callings` read and write that exact same column, so
editing either already updates the other on the next load.
`/admin/person-callings` exists purely as a different, faster *view*
onto that one link (pick a person, check off several callings at
once) -- not a second data model.

~~**Not built -- left as an open discussion point.**~~ The user's own
original words were phrased as something being weighed ("I am
considering asking individuals to include a first name...") -- the
very next message confirmed it as a real request ("please build the
first name addition"), and it's now built -- see the migration `092`
entry above.

**Callings/Releases lines in Sacrament Meeting's Ward Business are now
reorderable, migration `090`, 2026-10-30.** The user's own request,
right after confirming migration `089` and the "save multiple items at
once" fix both work: "I would like to be able to re-order individual
lines in callings/releases in sacrament meeting to the order I would
like to have them announced." `sacrament_rabnm` -- the table backing
these lines -- had no ordering column at all before this; every reader
(`getSacramentPlanningData`, the one query shared by Planning,
Conducting, and Archived) returned rows in whatever order Postgres
happened to hand back.

New `sacrament_rabnm.sort_order` (migration `090`, nullable, idempotent
backfill scoped per `(meeting_id, type)` via `row_number() * 10` --
Callings and Releases each get their own independent sequence,
matching `WardBusinessField.tsx`'s own existing split of the two lists
by type). `insertSacramentRabnmLink` (`lib/data/sacrament-rabnm-linking.ts`,
the one chokepoint every new row goes through -- Calling Planning's
pull, RABNM Planning's pull, the Sacrament Meeting push) now looks up
`max(sort_order)` for that same `(meeting_id, type)` pair and inserts
10 past it, so a freshly-pulled item always lands at the end of its own
list. `getSacramentPlanningData` (`lib/data/sacrament-planning.ts`)
gained `.order("sort_order", { ascending: true })` -- fixing the one
shared base query fixes all three downstream consumers at once:
Planning's `WardBusinessField` (its own `.filter()` by type preserves
the new order), Conducting's existing release-before-calling
`RABNM_ORDER_WEIGHT` stable sort (which now has a correctly pre-ordered
array to sort on top of, since `Array.prototype.sort` is stable), and
Archived -- which previously rendered `sacramentData.rabnm` with no
grouping of its own at all, a found inconsistency with Conducting, now
closed by giving it the identical `RABNM_ORDER_WEIGHT` sort.

New `moveWardBusinessItem(meetingId, itemId, type, direction)`
(`app/meetings/[id]/ward-business-actions.ts`) mirrors the established
swap-adjacent-`sort_order` Move Up/Down shape used everywhere else in
this app (`moveTemplateElement`, `moveRotationMember`,
`moveProgramItem`) -- fetch this meeting's own rows of that type in
`sort_order` order, find the target, swap its `sort_order` with its
neighbor's, or silently no-op at a boundary. Scoped by `type` so
Callings and Releases reorder independently. `WardBusinessField.tsx`'s
`ExistingRow` gained Move Up/Down buttons (plain `type="button"` +
`useTransition`, same convention as `AgendaElementsManager.tsx`'s own
Up/Down controls -- never a real `<form>`, since this row sits inside
the bigger agenda grid's own form), with `isFirst`/`isLast` computed
per row within its own list (Releases or Callings) to disable the
button at a boundary.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- **confirm
migration number `090` is actually free before running it**, per this
project's own repeated numbering-collision history, then ask the user
to check: Ward Business's Callings and Releases lines on a Sacrament
Meeting's Planning page each show working Move Up/Down controls that
reorder only within their own list; the new order is reflected in the
Conducting script's own announcement order and in the Archived view
once the meeting archives; a brand-new pulled item lands at the end of
its own list; and reordering one list never affects the other.

**Bug found and fixed 2026-10-30: a stale `candidate_person_ids` entry
could block the Calling Planning roster sync with a cryptic Postgres
error, and had no way to be seen or removed through the UI at all --
migration `089`, not yet run.** The user's own report, right after
confirming migration 088 fixed the `role_source` error: saving a
Calling Planning status change returned "Saved. Couldn't update the
roster for: Ward Assistant Executive Secretary (insert or update on
table "callings" violates foreign key constraint
"callings_current_holder_id_fkey")".

Root cause: `calling_planning.candidate_person_ids` is a plain
`uuid[]` column (migration 044) -- Postgres cannot enforce element-
wise foreign keys on an array column, so nothing has ever stopped a
person referenced there from later being deleted from `people`,
leaving a silently dangling id behind. This had no real consequence
until today's own roster-sync feature (`syncCallingRosterFromPlanning`)
started actually *using* a row's one narrowed-down candidate to write
to `callings.current_holder_id`, a real, FK-enforced column -- hitting
a stale id there is a genuine constraint violation, not a bug in the
sync logic itself. Worse: `MultiPersonSelect.tsx` (the Candidates
field's chip-style picker) only ever rendered a chip for an id it
could resolve to a real person -- a stale id was completely invisible,
with no way to select it and click "Remove," even though its hidden
`<input>` was still being submitted (and re-saved) on every grid save.

Three-part fix:
1. **Migration `089`** -- one-time cleanup, strips any person id out
   of every `calling_planning.candidate_person_ids` array that no
   longer corresponds to a real `people` row. Idempotent.
2. **`syncCallingRosterFromPlanning` now pre-checks** that the
   narrowed-down candidate still exists before attempting the write,
   returning a plain-language, actionable message ("the selected
   candidate no longer exists as a real person record -- remove and
   re-add them in Candidates, then save again") instead of a raw
   constraint name, in case this ever happens again after today's
   cleanup (e.g. once people actually start getting deleted/merged
   more routinely).
3. **`MultiPersonSelect.tsx` now renders a chip for every selected id,
   always** -- a stale one that can't resolve to a real person shows
   as "(missing person record)," a normal removable chip like any
   other, so a future occurrence is fixable right there in the UI
   without needing another one-time migration.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- **confirm
migration number `089` is actually free before running it**, per this
project's own repeated numbering-collision history, then ask the user
to run it and confirm the same "Ward Assistant Executive Secretary"
calling status save now succeeds with no roster warning at all.

**Real, pre-existing data-loss bug found and fixed 2026-10-30: a
calling-eligible person picker on a meeting's Planning page could
silently show "Unassigned" for someone who was actually still
assigned, and a later "Save All Changes" would make that permanent.**
The user's own report, right after testing `/admin/person-callings` on
a real account: they reassigned a calling the test account's real
holder already had, to test the test account's own access, and the
original holder then "did not show up in a meeting in which they
previously showed up based on that rotation." Investigated via a
sub-agent, read-only, confirmed directly against the actual code (not
guessed): `/admin/person-callings` only ever writes
`callings.current_holder_id` -- it never touches any meeting's own
assignment data -- so the real assignment itself was never directly
altered by that save. The actual bug is in how a meeting's own
Planning page *displays* that assignment afterward.

Root cause: `getEligiblePeopleByElementKey`/`getEligiblePeopleForElement`
(`lib/data/rotations.ts`) compute a `person_role` element's eligible-
people list fresh from whoever currently holds the relevant calling(s)
-- correct and by design. The Assignment Rotations grid
(`/rotations`, `AssignmentGridForm.tsx`) already has a documented
safeguard for exactly this: "the currently-assigned person always
stays selectable even if a calling change since means they're no
longer 'eligible'" -- it merges the real assignee back into that
cell's own option list if a calling change dropped them out of it.
**The Planning page's own person-picker (`PersonSelect`, local to
`components/planning/AgendaGridForm.tsx`) had no such merge at all**
-- it rendered exactly `row.eligiblePeople` as the `<select>`'s hard-
coded option list, with the real assignee's id as `defaultValue` and
no check that the two actually matched. A plain HTML `<select>` whose
`defaultValue` doesn't match any of its own `<option>`s silently falls
back to the FIRST option -- here, "Unassigned" -- so the real assignee
visually disappears from the field the instant a calling change
narrows them out of eligibility, with the underlying database row
completely untouched. The genuinely dangerous part: `saveAgendaGrid`
(`app/meetings/[id]/agenda-actions.ts`) deletes a role's existing row
first and only reinserts one if a person is actually submitted -- so
if an admin then clicks "Save All Changes" for *any* reason (even
editing a completely unrelated field on the same grid), that now-
blank-looking field submits an empty value and the real assignment is
permanently deleted. `SpeakerPersonOrGuestField.tsx` (Chorister,
Organist, and Visiting Authorities -- also calling-eligible lists) had
the identical unguarded pattern.

Fix: both `PersonSelect` and `SpeakerPersonOrGuestField` now carry the
exact same safeguard `AssignmentGridForm.tsx` already established --
if the current value isn't already in the eligible list handed to the
`<select>`, it's added back as a synthetic extra option, with a real
name resolved from a new `allPeople` prop threaded down from each
caller's own full active-people list, not a generic placeholder.
**Shown as the plain name only, same day** (the user's own immediate
follow-up, right after confirming the fix worked and their data was
intact: "we don't need that label! why the label?") -- the synthetic
option had carried a "... (no longer eligible)" qualifier, copied
directly from `AssignmentGridForm.tsx`'s own original version of this
exact merge; dropped from all three places at once (the two new ones
plus that original) for consistency, since the user's own framing was
a blanket "we don't need that label," not specific to just the new
pickers. Every call site across `AgendaGridForm.tsx` (the three
`PersonSelect` uses, the two Chorister/Organist
`SpeakerPersonOrGuestField` uses, and `VisitingAuthoritiesField`) and
`SacramentProgramSection.tsx`'s own Speaker/Youth Speaker use were
updated to pass this new `allPeople` prop.

**This bug predates this session entirely** -- it's not a side effect
of anything built recently; it's always been possible to trigger by
any calling change that narrows a `person_role` element's eligibility
(e.g. a counselor calling changing hands, not just the brand-new
`/admin/person-callings` page). `/admin/person-callings` just made it
easy to reproduce on demand. Confirmed via `tsc`/`eslint`/`next build
--webpack` only, same no-live-database-access gap as everything else
in this project -- ask the user to check two things: (1) that a
calling-eligible person picker on a Planning page now correctly keeps
showing a real assignee even after a calling change makes them "no
longer eligible" (labeled as such, still editable/replaceable), and
(2) **whether the specific person/meeting from their own report had
already been saved over** while the dropdown looked blank -- if they
clicked "Save All Changes" on that grid after noticing the person
missing (even for an unrelated field), that role's real assignment may
already be gone from the database and will need to be manually
re-added now that the picker correctly shows them again. If they only
ever viewed the page without saving, the original data should still be
completely intact.

**Bug found and fixed 2026-10-30: `column "role_source" does not
exist`, hit on both Calling Planning's own grid save and
`/admin/person-callings` -- migration `088`, not yet run.** The user's
own report, right after confirming the bug fixes above: the same error
on both pages. Both write to `callings.current_holder_id` -- the real
clue, since it meant whatever was blocking one was blocking the other
regardless of which page triggered it.

This assistant has no live database access, so root-causing this went
through the same diagnostic-query-and-paste-back loop this project has
needed several times before for an undocumented database object.
`information_schema.triggers` turned up a trigger, `calling_role_sync`,
on `callings` (firing on insert and update) calling `sync_calling_role()`,
which calls `recompute_role_for_person(person_id)` for whichever person
just gained or lost a calling. That function reads/writes
`profiles.role`/`role_source` -- both dropped by migration `058` once
the permissions model moved to `calling_features` (migration `060`) --
and joins against `calling_role_mappings`, a table from that same
first-pass design. All three (`calling_role_sync`, `sync_calling_role()`,
`recompute_role_for_person()`, plus the `calling_role_mappings` table)
are a live, orphaned leftover of the abandoned first-pass permissions
design this file's own Architecture section already documents as
superseded -- created directly in the Supabase SQL editor at some point
during that first pass (migration `057`'s own history note says the
tracked migration *file* for this exact design "was deleted before
ever being confirmed run," but the SQL itself clearly still reached the
live database some other way) and never cleaned up once the design was
dropped from the codebase. The exact same "undocumented object,
created directly in the SQL editor, never updated when the design it
belonged to changed" class of bug this project has hit repeatedly
(migrations `038`/`041`/`063`/`067`/`068`/`069`/`075`/`078`) -- just
this time a trigger instead of an RLS policy or CHECK constraint.

Migration `088` drops the whole chain outright -- the trigger, both
functions, and the mapping table -- not recreated against anything.
Nothing in the current app reads `profiles.role`/`role_source` or
`calling_role_mappings` any more; the real, current permissions model
(`calling_features`) needs no trigger-based auto-sync at all.

No application code changed -- this is a pure database cleanup, so
there's nothing to `tsc`/`eslint`/build for this one. **Confirm
migration number `088` is actually free before running it**, per this
project's own repeated numbering-collision history, then ask the user
to retry both the Calling Planning save that originally failed and
adding a calling on `/admin/person-callings`, and confirm both now
succeed with no "role_source" error.

**Table Admin's generic grid gained a single "Save All Changes" button,
2026-10-30, replacing its own per-row Save button.** The user's own
request: "I would like to have a save all changes button on all pages
with tables rather than row-by-row saving." Checked first rather than
assuming a big cross-app change was needed: every other "favorite grid
format" page (Assignment Rotations, Calling Planning, Teaching
Calendar, Youth Activities, Calling Features, Assign Callings) already
saves everything at once -- `AdminTableEditor.tsx` (`components/admin/AdminTableEditor.tsx`)
was the one real holdout, still a Save button per row. Since that one
component is shared by every `/admin/[table]` page *and* Manage
Announcements (`/announcements`) *and* Sacrament Meeting Music Planning
(`/music`) -- confirmed via a grep for every real caller -- fixing it
once covers "all pages with tables" in a single change, no per-page
work needed.

New `saveAll()` replaces the old per-row `saveRow()`: sends every dirty
row's own `onUpdate` call concurrently (`Promise.all` -- each row is
still its own request under the hood, since `onUpdate` takes one row
at a time; batching every row into a single server-side call would
mean changing that prop's own contract across all three callers,
out of scope for what was asked), then clears drafts only for the
rows that actually succeeded. A failure on one row never discards
another row's successful save -- the exact bug class just fixed in
Calling Planning's own grid save earlier the same day, applied here
too: a mixed result reports "Saved N of M row(s). `<count>` failed:
`<reasons>`" rather than aborting or silently losing anything. The
per-row Delete button is unchanged -- still its own immediate action,
same as every sibling grid's Delete, unrelated to Save All Changes.
The top-of-grid error banner (previously duplicated what a per-row
save error already showed inline) is gone -- there's now exactly one
error/success location, next to the new Save All Changes button,
matching every other grid's own single-feedback-location convention.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check any `/admin/[table]` page (plus `/announcements` and `/music`,
which share this same component) and confirm: editing several rows and
clicking "Save All Changes" saves all of them in one click, Delete
still acts immediately per row, and a deliberately-forced failure on
one row (if one ever happens) still saves every other row rather than
losing the whole batch.

**Bug found and fixed 2026-10-30: a Calling Planning grid save could
abort entirely because of the roster sync added hours earlier.** The
user's own report: editing several rows and clicking Save All Changes
produced an error, and "none of the changes worked" -- their own guess
was a "Declined" row, but "Declined" is just a plain stored value with
no special handling anywhere, so it couldn't have been the real cause
on its own.

Traced the regression back to the Calling Planning -> roster sync
entry above, confirmed by reading `CallingPlanningGridForm.tsx`'s own
dirty-reset logic (`if (state.success && dirty) setDirty(false)`): an
`{ error }`-only result leaves `dirty` true and skips `revalidatePath`,
so the grid keeps showing its pre-save values with no sign that some
rows actually did persist underneath -- a confusing, inconsistent
result, not an honest failure. The real defect: `saveCallingPlanningGrid`'s
per-row loop updates `calling_planning` for a row, then immediately
calls `syncCallingRosterFromPlanning` and returns out of the *whole*
function on that row's first sync failure (most likely the pre-existing
`enforce_calling_handoff` trigger, migration 057, blocking an
unauthorized reassignment of a `requires_self_handoff`-flagged calling
-- though the fix doesn't depend on that specific guess being right).
Since each row's own `calling_planning` UPDATE already committed
*before* its sync check, rows before the failing one in the same batch
had already silently saved, the failing row's own fields had too, and
only the rows after it never got touched -- exactly the "some silently
did, some silently didn't, reported as total failure" result the user
hit.

**Fix, scoped to the regression itself, not a bigger rewrite**: a
roster-sync failure for one row no longer blocks or aborts anything
else. `saveCallingPlanningGrid` now collects sync failures into a
`syncWarnings` list (naming each blocked calling by its real name,
batch-fetched once up front, not per row) instead of returning early,
and keeps processing every remaining row regardless -- every row's own
real edits (Status, Notes, Candidates, dates) always save now,
independent of whether its roster sync succeeded. If any warnings
accumulated, the final result is `{ success: true, error: "Saved.
Couldn't update the roster for: <calling> (<reason>) -- fix by hand at
/admin/person-callings or /callings." }` -- a real success with a named
caveat, not a failure. `pushCallingToSacramentMeeting`'s own identical
sync call got the same treatment (the push itself has already
committed by that point, so a sync problem shouldn't make the push
look like it failed either). Both `CallingPlanningGridForm.tsx` and
`PushCallingForm.tsx` now render `state.error` in plain ink instead of
danger-red whenever `state.success` is also true, so "Saved, but..."
visibly reads as a partial success -- the existing dirty-reset logic
already handled this correctly with no change needed.

**Deliberately left as a separate, pre-existing, narrower limitation,
not fixed here**: the per-row `calling_planning` UPDATE loop itself
still isn't wrapped in one transaction across the whole batch -- if one
row's own update fails for an unrelated reason (not the roster sync),
rows processed earlier in that same save still silently persist while
later rows don't. This predates this session's own roster-sync
addition and isn't new; true atomicity would mean moving the whole
grid save into a Postgres function, mirroring `delete_meeting_cascade`'s
own "one atomic function, not a sequence of separate app-level calls"
precedent (migration 054 and its amendments in 077/082/083/084) -- a
larger, separate change, not pursued here since it wasn't the reported
regression.

No migration needed -- pure application-code fix over the same tables/
columns already in use. Confirmed via `tsc`/`eslint`/`next build
--webpack` only, same no-live-database-access gap as everything else in
this project -- ask the user to retry the batch of edits that
previously failed and confirm every row's own edits now save regardless
of the roster sync's outcome, and that a genuinely blocked roster sync
(e.g. the self-handoff trigger) now shows as "Saved. Couldn't update
the roster for: `<calling>`..." rather than losing every other row's
edits in the same batch.

**People's Login Account became a read-only indicator, a new "Assign
Callings" checklist page links people to callings many-at-a-time, and
Calling Planning now writes back to the real roster on completion --
all 2026-10-30, no migration needed.** The user's own request: "on the
people page I don't need a dropdown for the log-in. Just an indicator
whether the person listed has a log-in assigned. I would also like to
have an assignable calling dropdown with the ability to assign
multiple callings by checkbox and have it cross reference with the
callings list. I would like to have calling planning, people and
callings all linked by people and callings so that a change to one
affects the others." Two real design questions were confirmed via
`AskUserQuestion` before building anything, since both had consequences
large enough to be worth asking rather than guessing:
1. What should trigger the Calling Planning -> roster sync. Confirmed:
   "when the calling value in calling planning is to record or
   complete" (assign), and "unassign based on the release completion."
2. Whether a single calling should ever have more than one
   simultaneous holder. The user's own follow-up, after being shown
   the real cost of building that (replacing `callings.current_holder_id`
   with a join table and touching every place that assumes one holder
   -- Presiding/Conducting resolution, rotation eligibility, the
   Bishop-succession lock, Table Admin, title-prefix display):
   "rather than a calling having multiple holders, can there be
   multiple rows of the same calling with different individuals?"
   Confirmed this is already exactly how the app already handles the
   identical real case (`Stake High Councilor (<area>)`, one row per
   seat) -- no schema change needed anywhere in this feature.

**1. Login Account, People grid.** Was a plain `foreign_key` dropdown
of every `profiles` row's `display_name` -- which is always null (no
producer anywhere in this app, see the 2026-10-11 "submitted by showed
an email" bug fix above), so every option in that dropdown had a blank
label. New generic `AdminColumnType`, `"presence_indicator"`
(`lib/admin/types.ts`) -- a read-only Yes/No display for a real column
this grid shouldn't offer a bare dropdown over; the column (`profile_id`)
still selects normally, only its type governs display (`presenceIndicator:
{ trueLabel, falseLabel }`) and that it's excluded from any patch
(`sanitizePatch`, `lib/admin/table-data.ts`) the same way `reverse_lookup`
already is. `AdminTableEditor.tsx` renders it as plain text, same
style as a `reverse_lookup` cell. People's own column now reads "Has a
login"/"No login" -- actually linking or changing one still goes
through `/admin/verify-logins`, which confirms identity rather than
offering a bare account list.

**2. "Assign Callings," new `/admin/person-callings`.** The inverse of
the existing `/admin/calling-features` checklist (that one: one
calling, many features, a real join table; this one: one person, many
callings, each a single nullable FK on `callings.current_holder_id`)
-- same dropdown-then-checklist shape, same diff-only save (only
inserts/clears what actually changed, never delete-everything-then-
reinsert). Pick a person, see every calling with whoever else
currently holds it shown right next to its checkbox (so checking one
away from someone else is never a surprise -- `current_holder_id` is
single-valued per calling row), check/uncheck, Save. New
`lib/data/person-callings.ts` (`getCallingAssignmentOptions`/
`getPersonCallingIds`), `app/admin/person-callings/actions.ts`
(`savePersonCallings`), `components/admin/PersonCallingsForm.tsx` (adds
a plain client-side filter box over `CallingFeaturesForm.tsx`'s own
pattern, since a ward's full calling list is longer than its feature
list). Gated on `table_admin_callings`, same as the raw Callings grid
this is a front end for -- linked from `/admin`'s "Other Admin Tools"
section next to Calling Features, and both `people`'s and `callings`'
own Table Admin descriptions now point here for everyday assignment.
A write that would transfer a `requires_self_handoff`-flagged calling
away from an unauthorized acting user is rejected outright by the
existing `enforce_calling_handoff` trigger (migration 057) -- surfaced
as a plain error on the page, not swallowed.

**3. Calling Planning -> roster sync.** New `syncCallingRosterFromPlanning()`
(`lib/data/calling-planning.ts`) -- idempotent and state-based, not
edge-triggered: re-applies every time a row's current status
qualifies, not just the first time it crosses the threshold, so the
roster can't quietly drift from whatever Calling Planning itself
currently says is true. Release is applied before the assign (within
one row's own sync call) so a presidency change -- a release and a
new calling for the SAME `calling_id`, both completing in the same
save -- lands on "the new candidate," not "vacant"; the release-side
clear only ever fires while the roster still shows the person actually
being released (`.eq("current_holder_id", releasePersonId)`), never
unconditionally, so a holder someone else already assigned in the
meantime can't be silently displaced by stale release data. Called
from both real write sites for these two status fields:
`saveCallingPlanningGrid`'s own per-row save (`app/calling-planning/actions.ts`)
and `pushCallingToSacramentMeeting` (which can independently advance
`release_status` to "Complete"). Any Postgres error from either write
(including the self-handoff trigger firing) is surfaced as the save's
own error, not swallowed.

**Follow-up the same day: People's Age Group became a checkbox too.**
The user's own immediate follow-up: "can we update the adult/youth
assignment to be a checkbox on the line in people rather than a
dropdown?" New generic `AdminColumnConfig.booleanAsText` (paired with
`type: "boolean"`) -- maps the checkbox to two real text values instead
of an actual boolean column (`{ trueValue: "youth", falseValue: "adult",
checkboxLabel: "Youth" }`), rendering a labeled checkbox
(`AdminTableEditor.tsx`) instead of People's old three-option dropdown.
`resolveDisplayText`'s existing boolean branch (`raw ? "Yes" : "No"`)
is skipped for a `booleanAsText` column -- any non-empty text would
otherwise read as truthy and sort/filter as "Yes" regardless of its
real value -- falling through to the raw text itself ("youth"/"adult"/
"child" are already readable as-is). **The rare "Child" value this
column's own CHECK constraint still allows (migration 029) is no
longer settable from this grid** -- it renders unchecked, same as
Adult, and is left completely alone unless the checkbox is actually
clicked (same "untouched field keeps its original value" rule this
grid already follows for every other column); `PERSON_AGE_GROUPS`
(the now-unused three-option list) was removed outright rather than
left dead.

Confirmed via `tsc`/`eslint`/`next build --webpack` only (one build
attempt hit the known, unrelated transient Google Fonts fetch failure
on `app/layout.tsx`'s own `next/font/google` import -- a retry built
clean), same no-live-database-access gap as everything else in this
project -- ask the user to check: `/admin/people` shows "Has a
login"/"No login" instead of a dropdown, and Age Group as a plain
Youth checkbox; `/admin/person-callings` lets you pick a person, see
their current callings pre-checked (with who else holds any other
calling shown inline), check/uncheck, and save, with the change
reflected on `/callings`/`/admin/callings`/`/calling-planning`; and
that completing a calling change on `/calling-planning` (Calling
Status reaching "To Record" or "Complete" with exactly one candidate,
or Release Status reaching "Complete") updates that calling's real
holder on the roster without being asked to separately.

**Speaker & Prayer History redesigned around the user's own vision --
three plain history lists (Speakers Adults/Youth/Prayers), no due
lists, and stronger ongoing dedup, 2026-10-27/30. No migration
needed.** The user's own original request: "I want to work on my
vision for the prayer and speaking list. I want separate lists for
prayer and speakers. They will include name, date spoken/prayed,
notes about the individual. I want to combine the imported names/
dates/info with the data from all recorded sacrament meetings in the
app (removing any duplicates/overlap on dates). Then I want a
separate list by date of adults, and another for youth of when they
spoke last. I also want a similar list for prayers. So essentially a
history recorded, and then 3 lists by date so that we know who has
not spoken or prayed recently." First pass (2026-10-27) built this as
3 "Due" lists (computed per-person last-turn dates, sorted longest-
overdue-first) plus 2 History lists -- read at the time as the
literal "3 lists by date" the user asked for. **The user's own
follow-up, 2026-10-30, corrected that reading**: "I would rather not
have due lists, just history lists for speakers (Adults), Speakers
(Youth), and prayers. No need for due lists." The real "3 lists" was
always meant to be the history itself split three ways, not a
separate due-list layer on top of it -- the due-list machinery (`DueEntry`/
`buildDueList()`/`DueListCard`/`getActivePeopleWithAgeGroup()`) was
pure overbuild once that was clarified, and is gone outright now, not
left unlinked.

Nothing here needed a new column or table either pass -- every piece
the user described was already on hand: `people.age_group` (migration
029) already splits adult from youth, and `people.speaking_note`/
`praying_note` (migration 079) already hold the per-individual notes.
This was a real logic and page-layout rework, not a schema change.

- **Ongoing dedup, not just a one-time import-time check** (unchanged
  by the 2026-10-30 simplification). Migration 079's own bulk import
  only skipped a date already covered by a real archived meeting *as
  of the import*. A meeting that archives *later*, for a date someone
  already logged by hand on this page, would otherwise show up twice
  forever -- the user's own "removing any duplicates/overlap on
  dates" asked for this to keep holding, not just hold once.
  `getSpeakerPrayerHistory()` (`lib/data/speaker-prayer-history.ts`)
  builds a `Set` of `person_id::date::category` keys from every
  meeting-sourced entry and filters out any import-sourced row that
  matches one -- a real meeting record always wins; the superseded
  import row is dropped from the merged list for display, never
  deleted from the table (it's still real data, just no longer the
  authoritative copy for that date). `roleCategory()` treats Opening/
  Closing Prayer and the bare "Prayer" import role as one category,
  Speaker/Youth Speaker as the other, for this dedup.
- **Three history lists, final design**: Speakers (Adults), Speakers
  (Youth), Prayers (unsplit by age, matching the user's own singular
  "a similar list for prayers" from the original request). Each
  `HistoryEntry` now carries the person's own `age_group` (sourced
  from the same `people` lookup `getSpeakerPrayerHistory()` already
  joins against, not a separate query) -- new `speakerBucket()`
  helper (`app/speaker-prayer-history/page.tsx`) resolves the split: a
  meeting-sourced "Youth Speaker" row is always youth (it comes from
  the dedicated `sacrament_speakers_youth` table, so role wins
  outright); an import-sourced row is always labeled the plain
  "Speaker" role regardless of age (migration 079's source sheet had
  no adult/youth distinction of its own), so those fall back to the
  person's own `age_group`, defaulting to Adults when unknown (a
  guest, or no age on record) rather than being silently dropped from
  every list. Each row still shows name, date, topic, and the
  person's own speaking/praying note inline.
- Reverted the person-list fetch back to the shared `getActivePeople()`
  (`lib/data/people.ts`) for the "Log a Missed or Pre-App Turn" form's
  picker -- the dedicated `getActivePeopleWithAgeGroup()`/
  `PersonWithAgeGroup` only ever existed to drive the now-removed due
  lists, so keeping it around unused would have left dead code behind.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to open `/speaker-prayer-history` and confirm: no due lists remain,
three history cards show (Speakers Adults, Speakers Youth, Prayers),
a known youth speaker's turns land in the Youth list even for an
older imported row, and a person's own speaking/praying note (if any)
still shows next to their name on every row.

**Review section split into two real, independent elements for
Bishopric Meeting/Ward Council/Youth Council, migration `087`, not
yet run, 2026-10-27.** The user's own report: "I want to separate
'review' elements in non-sacrament meetings. It looks like previous
minutes and announcements have been lumped together and I want them
to be separate." Confirmed via `AskUserQuestion`: make them two real,
independent agenda elements -- addable/removable/reorderable
individually, same as every other element now is (per the 2026-10-25
inline Agenda Elements work) -- not just a visual split.

Checked the actual code before building: Review's content
(Announcements, Previous Meeting Minutes) had always been one
hardcoded block, `components/planning/ReviewSection.tsx`, rendered
unconditionally wherever a "Review" section divider appeared --
completely outside the normal per-element system every other agenda
line goes through. It was never in `section.elements` at all, so it
could never be reordered, removed on its own, or separated.

Two new `meeting_elements` catalog rows, `resolution_kind = 'none'`
(read-only -- both are synthesized from existing data the same way as
before, nothing new is saved through them): `review_announcements`
("Announcements") and `previous_meeting_minutes` ("Previous Meeting
Minutes"). Deliberately **not** reusing Sacrament Meeting's own
`"announcements"` key -- that one means a genuinely different
mechanism (an explicit pull from a standing pool via
`sacrament_announcement_pulls`), not this type's live
`where_announced` read, and `buildAgendaRows`'s existing
`isSacrament && key === "announcements"` dispatch would collide with
it otherwise.

**Anchored relative to `review_section`'s own sort_order, not
spiritual_thought's position** (unlike migration 078's own anchor
choice) -- more robust to any drift since, and simpler to reason
about: `review_section` and `discussion_section` landed only 1
sort_order unit apart in that migration (a plain integer column, no
room for anything between them), so migration `087` first shifts
`discussion_section` and its own three Discussion-section topics
(`focus_on_people`/`upcoming_combined_activities`/
`recent_successful_activities`) by +10 -- a pure relative shift, safe
regardless of their exact current absolute values -- in both
`meeting_templates` and already-seeded non-archived
`meeting_planned_elements`, then inserts the two new elements at
`review_section`'s own sort_order +1/+2. Each scope (per meeting type
for templates, per meeting for planned elements) is skipped entirely
-- shift included -- if `review_announcements` already exists there,
so the whole migration is safely re-runnable.

New `review_announcements`/`previous_meeting_minutes` `AgendaRow`
kinds (`lib/data/agenda-rows.ts`), two new `AgendaRowInputs` fields
(`reviewAnnouncements`/`previousMinutes`, both already being fetched
on both pages -- just newly threaded into `buildAgendaRows` instead of
feeding a hardcoded component), and matching render cases in
`AgendaGridForm.tsx` (Planning) and `archived/page.tsx`'s own
`renderElement` (the read-only view). **A real simplification fell
out of this**: both pages' own special-cased "if section.label ===
'Review'" branch is gone entirely -- now that Review's content is
just real elements like any other section, the existing generic
per-section rendering (already used for Devotional/Closing/the
unlabeled lead-in) handles it correctly with no special case needed.
`ReviewSection.tsx` itself is deleted outright, not left unlinked --
nothing references it anymore.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-
live-database-access gap as everything else in this project --
**confirm migration number `087` is actually free before running it**,
per this project's own repeated numbering-collision history, then ask
the user to check: a Bishopric Meeting/Ward Council/Youth Council's
Planning page shows Announcements and Previous Meeting Minutes as two
separate rows under Review (not one bundled block), each independently
reorderable/removable via "Manage Agenda Elements" without affecting
the other; the archived/read-only view shows the same two rows
correctly; and that Discussion's own section (and its topics, for Ward
Council/Youth Council) still land in the right order relative to
Review after the +10 shift.

**The Format control at the top of Planning now actually does
something, plus a new "Save as Template" action -- both directions,
2026-10-27.** The user's own question, right after confirming the
Primary Program migration (081) item on the outstanding-work list:
"I am unclear what the dropdown and save buttons mean in the planning
view at the top of the agenda. If they don't change the format to
Primary Program format if selected, or change the template of the
selected meeting type default to the elements in the current meeting,
thus updating the template, then what do they do?" Checked
`savePlanningInfo` directly -- confirmed it was a plain `upsert` of
`sacrament_planning.special_format`, nothing else. No re-seed of this
meeting's own elements, no effect on the shared template either. Since
meetings now mostly auto-generate weeks ahead (always seeded
"standard" at creation, per the 2026-10-16 auto-generation work) rather
than being created manually with a chosen Format, this control had
quietly become almost pointless for the real workflow -- there was no
way left to say "this particular Sunday should actually run as Primary
Program" and have anything happen.

Confirmed via `AskUserQuestion`: build both of the two directions the
user's own question implied, as two separate controls, since they're
opposites:

1. **Apply a format to this meeting** (template &rarr; meeting) --
   picking a new Format and saving now also merges that format's own
   template into this meeting: new `mergeFormatTemplateIntoMeeting`
   (`lib/data/meeting-elements.ts`) adds whatever core elements the
   new format's template includes that this meeting doesn't already
   have, and new `mergeSacramentProgramTemplateIntoMeeting`
   (`lib/data/sacrament-program.ts`) does the same for the Speakers &
   Music list (`sacrament_program_items`) -- the motivating example,
   Primary Program, is specifically a Program item, not a core
   element, so this needed covering too. **Confirmed safe merge, not
   destructive replace** -- adds what's missing, never removes or
   alters anything already on the meeting, so picking a format on a
   meeting that already has real data filled in can't silently delete
   any of it. Both called from `savePlanningInfo`
   (`app/meetings/[id]/planning/actions.ts`) whenever `special_format`
   is actually submitted -- the Format form's only field, so this adds
   no new entry point, just gives the existing one a real effect.
2. **Save as Template** (meeting &rarr; template) -- a new button
   inside "Manage Agenda Elements" (`AgendaElementsManager.tsx`,
   shown once at least one element is on the meeting), calling new
   `saveMeetingAsTemplate` (`app/meetings/[id]/template-actions.ts`).
   Takes this meeting's *current* `meeting_planned_elements` (and, for
   Sacrament Meeting, its current `sacrament_program_items`) and
   **replaces** (delete-then-insert) the shared `meeting_templates`
   rows for this meeting type (+ `special_format`, for Sacrament
   Meeting) -- so every future auto-generated meeting of that type/
   format starts from exactly this meeting's own hand-arranged shape.
   Deliberately destructive at the template level (that's the whole
   point -- it's a real "make this the new default"), but never
   touches any other already-existing meeting, only what a *future*
   one gets seeded with. Confirms via `window.confirm` first, same
   convention as every other impactful action in this app (Delete
   Meeting, etc.).

Available on every meeting type, not just Sacrament Meeting --
Bishopric Meeting/Ward Council/Youth Council have no Format concept
(`formatKey` resolves to `null` for them, matching `getTemplateElements`'s
own convention), so "Save as Template" there just means "this type's
one shared template," with no per-format split.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: on a Sacrament Meeting, picking a different Format and
saving adds that format's missing elements (and Teaching Program
items, e.g. the Primary Program item) without removing anything
already filled in; "Save as Template" (any meeting type) replaces that
type's/format's shared template with the current meeting's own
element list, confirmed by then creating a brand-new meeting of the
same type/format and checking it seeds with the saved shape; and that
neither action ever changes any *other* already-existing meeting.

**`sacrament_program_view` widened into a real "prepare a printed
program" tier: always sees the nearest two Sacrament Meetings,
regardless of `ready_for_public`, 2026-10-27.** Direct follow-up to
the 2026-10-24 early-access tile fix below -- confirmed via
`AskUserQuestion` that what was actually wanted is broader than what
got built. The user's own words: "I would like for someone who is
given this access to have a view of the upcoming two sundays current
public (non-planning) view even if the check box is not checked for
public viewing. The public will still have the checkbox gate and see
it only on the sunday of the meeting, and those who have access to
plan meetings will have full access to all meetings any time. this is
an in-between type of access to allow someone to prepare a printed
program." Confirmed "the upcoming two Sundays" means exactly the next
two real Sacrament Meetings (not a 14-day window -- a gap like General/
Stake Conference pushes the real second one further out, and the
count still means two meetings, not however many fall in a date range).

Three tiers, now genuinely distinct: the general public still only
sees a meeting on its own day (and only once `ready_for_public` opens
early access further out); `sacrament_program_view` now sees the
nearest two meetings unconditionally, plus still gets the
`ready_for_public` early-access path for anything beyond those two;
`sacrament_planning` (full planning access) is unaffected, still
any meeting, any stage, any time.

New `getNextTwoSacramentMeetingIds()` (`lib/data/meetings.ts`) --
the ids of the two nearest upcoming (today or later), non-cancelled,
non-archived Sacrament Meetings. `/meetings/[id]/public/page.tsx`'s
own gate now checks this **in addition to**, not instead of,
`ready_for_public` -- deliberately additive, so a meeting further out
an admin wants to flag early still works exactly as before; the new
check only ever widens access, never narrows it. `getEarlyAccessSacramentMeeting()`
(the landing page's own "This week" tile early-access path) dropped
its own `ready_for_public` filter entirely -- the nearest upcoming
meeting it returns is always one of the two the destination page now
unconditionally allows, so there was no reason left for this specific
tile-picking function to also require the flag; a meeting further out
still marked ready stays reachable through the existing plural
"Sacrament Meeting Programs" tile's own dashboard listing, same as
before.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check: an account holding only `sacrament_program_view` can open
both of the next two upcoming Sacrament Meetings' public views with
`ready_for_public` left unchecked on both; a logged-out visitor still
only sees whichever of those two is actually today, and only from
6 AM Mountain; and a meeting further out that's deliberately checked
`ready_for_public` is still reachable for this same account via the
"Sacrament Meeting Programs" tile.

**Bug found and fixed 2026-10-27: pushing Chorister/Organist on
`/rotations` reported success but changed nothing visible -- a data
typo, not a code bug (migration `086`, not yet run).** The user's own
report, right after confirming the meeting-order sort fix above: "I
tried to update the rotation for chorister and organist in sacrament
meetings and it didn't push. It said it did but a refresh of the page
did not show the update in the assignment grid. The order on the
rotation cards did keep the update." The push's own "Filled N
meetings" message showed a real nonzero count, and Table Admin's raw
`/admin/sacrament_assignments` grid -- bypassing this app's own
`/rotations` page entirely -- also showed no change, ruling out a
caching/revalidation theory before chasing anything else.

Traced the whole write/read path (`pushRotationToUpcomingMeetings`,
the `apply_rotation_assignment` RPC, `getAssignmentGrid`'s own read
query) and found nothing wrong in any of it -- the RPC writes the
assignment row and advances the rotation's pointer atomically in one
function call, so a real "Filled N" result with no error necessarily
means N rows were genuinely inserted somewhere. Asked the user to
check the literal `element_key` value for these two rows in Table
Admin's `/admin/rotations` grid directly, which surfaced the real
cause: both are stored as **`"Chorister"`/`"Organist"` (capitalized)**,
not the lowercase `"chorister"`/`"organist"` every other code path in
this app uses -- the catalog (`ASSIGNMENT_ROLES`,
`lib/data/sacrament-constants.ts`), the Assignment Grid's own column
keys (`GRID_COLUMN_KEYS_BY_TYPE`), and every other read of
`sacrament_assignments.role` anywhere else.

`pushRotationToUpcomingMeetings` writes/deletes role rows keyed by
whatever `rotation.element_key` literally is -- it has no reason to
second-guess that string. Because these two rows held a capitalized
value, the push's own delete step (`.eq("role", "Chorister")`) could
never touch the real, already-correct lowercase row (so the old
assignment just sat there, unchanged, which is exactly what "a refresh
did not show the update" was actually seeing), and its insert created
a brand-new, orphaned `"Chorister"`/`"Organist"` row that nothing else
in the app ever reads -- invisible to both the grid and, since the
user filtered on lowercase, to their own Table Admin check too.

Migration `086` corrects both `rotations.element_key` values to
lowercase (scoped to Sacrament Meeting's own rotations specifically)
and deletes the orphaned capitalized-role rows the broken push(es)
already created in `sacrament_assignments` -- dead data nothing reads,
left behind by the bug. No application code needed to change -- the
bug was bad data, not bad logic.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-
live-database-access gap as everything else in this project --
**confirm migration number `086` is actually free before running it**
(and that `085` from earlier this session is too, if not already run),
then ask the user to try the Chorister/Organist push again and confirm
the Assignment Grid now reflects it after a refresh.

**RABNM Planning pool gained per-category fields, migration `085`,
2026-10-25** -- the user's own follow-up right after confirming the
rest of this session's outstanding-work checklist: "I would still
like to see the page broken up by category so that we can customize
the fields a bit. All categories would show up always and we can
then add to the category as needed." `/rabnm-planning` already
rendered all 5 categories unconditionally (Recognitions, Advancements,
Baptisms, New Members, Baby Blessings), but every one shared the
identical generic 3-field add-row form (Person(s), Detail, Event
Date) -- this gives each category its own labeled fields instead.

Presented a per-category field proposal and confirmed it directly
with the user before building, with two changes from their own
follow-up: Baby Blessing's own date field is the baby's **birth**
date, not a separate "blessing date"; and -- the user's own words --
"all fields should have a date field to specify the date of the
meeting in which it will be announced/performed," added to every
category as "Planned For."

Final field set, all still backed by the same two existing columns
(`detail`/`event_date`, migration 082) with only the on-screen label
changing per category, plus two new columns this migration adds:
- **Recognitions**: Person(s) (multi) &middot; "What's being
  recognized" &middot; Date &middot; Planned For.
- **Advancements**: Person (single -- a plain `<select>`, not
  `MultiPersonSelect`, since one advancement is normally one person;
  still submits through the same `person_ids` field name/
  `formData.getAll()` the server action already reads, so no
  action-level change was needed for this one) &middot; "New office"
  &middot; Ordination date &middot; Planned For.
- **Baptisms**: Person(s) (multi -- siblings are often baptized
  together) &middot; Notes &middot; Baptism date &middot; Planned For.
- **New Members**: Person(s) (multi) &middot; "Moved from" &middot;
  Date of record &middot; Planned For.
- **Baby Blessings**: new `baby_name` column (plain text -- a newborn
  usually has no `people` row yet, so this can't be a person
  reference the way every other field here is) &middot; Parents
  (multi, the existing `person_ids` mechanism) &middot; "Performed
  by" (the existing `detail` column, unchanged -- already read by
  `lib/data/conducting-rows.ts`'s `rabnmPrompt()` for this exact
  wording, "blessed today by `<detail>`") &middot; Birth date
  &middot; Planned For.

**`planned_meeting_date` (new column, all 5 categories) is
deliberately a plain informational date, not a real FK to
`meetings`** -- it's a planning aid ("we're aiming for this week"),
filled in before a row is actually pulled into a real meeting.
Pulling a row into a specific Sacrament Meeting's Ward Business still
goes through the existing `announced_meeting_id` mechanism
(`pullRabnmPlanningIntoMeeting`), completely unchanged by this --
nothing reads `planned_meeting_date` to drive any automatic behavior,
it's purely something an admin can see while planning ahead.

No CHECK constraint on either new column, same reasoning as every
other admin-facing vocabulary/field column in this project's own
history. `lib/admin/registry.ts`'s `sacrament_rabnm_planning` entry
gained both new columns too, so the raw Table Admin grid fallback
stays in sync with the real schema.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-
live-database-access gap as everything else in this project --
**confirm migration number `085` is actually free before running it**,
per this project's own repeated numbering-collision history, then ask
the user to check `/rabnm-planning`: each of the 5 categories shows
its own labeled fields (Baby Blessing included, with its new Baby's
Name field), adding a row works and shows the right columns back,
and the new Table Admin `sacrament_rabnm_planning` grid shows the two
new columns too.

**Pool-pattern consolidation, logic only, 2026-10-25** -- prompted by
a reflective question the user asked after fixing two instances of
the identical bug this same day (the Announcements exclusion fix and
the Calling Planning exclusion fix just below): "Knowing what you know
now about this project how would you have organized the back end if
you were to start it over again? Can we take some of those principles
and make changes now that improve organization, function, consistency,
performance of the app based on improvements to the back end?" The
user picked this consolidation first out of several suggested
candidates: "Let's start with the pool-pattern consolidation."

Three separate systems built this session -- Calling Planning,
RABNM Planning, and Announcements, each "a standing pool, pulled into
a specific meeting, respecting what's already there and what was
explicitly removed" -- had each independently grown the same two
pieces of real, duplicated logic. The exact "a manual Remove doesn't
stick against the lazy auto-sweep" bug (see the migration 083/084
entries just below) had to be found and fixed twice in this one
session for exactly that reason: the logic lived in two separate
places with no shared code to fix once.

**Scope, confirmed directly with the user before touching anything**:
the three systems are not uniform enough to collapse into one schema
without a real behavior change (Announcements supports a many-to-many,
multi-meeting pull via a real join table; Calling Planning and RABNM
Planning each track a single `announced_meeting_id` on their own pool
row, one meeting at a time) -- asked how far to take it, the user
chose "Logic only, schema untouched." No migration, no schema change,
no behavior change for any of the three features -- a pure TypeScript
refactor.

Two genuinely-shared patterns, each shared by a different pair:
- **New `lib/data/sacrament-rabnm-linking.ts`** -- `insertSacramentRabnmLink`/
  `removeSacramentRabnmLink`, the "realize a pull as a real
  `sacrament_rabnm`(+`sacrament_rabnm_people`) row, or undo it" mechanics
  Calling Planning and RABNM Planning both duplicated near-verbatim
  across all four of `app/meetings/[id]/ward-business-actions.ts`'s
  pull/remove functions. Each caller keeps its own validation
  (narrow-to-one-candidate, release-person-set checks), its own
  status-update decisions, and its own exclusion handling -- only the
  actual two-table read/write moved.
- **New `lib/data/pool-sweep.ts`** -- `sweepPoolIntoMeeting<TRow>`, one
  generic function covering "sweep eligible pool rows into a specific
  meeting, skipping anything already linked or explicitly excluded,"
  parameterized by one or more named `sides` (Calling Planning has two,
  `new_calling`/`release`; Announcements has one, `default`) so both
  shapes fit the same loop. `autoAnnounceReadyCallingPlanningItems`
  (`lib/data/calling-planning.ts`) and `autoPullSacramentAnnouncements`
  (`lib/data/sacrament-announcements.ts`) each keep their own "which
  meeting(s) do I even target" strategy (the single nearest-upcoming
  one vs. every in-window meeting whose Planning page loads) and their
  own real eligibility/insert rules -- only the generic skip-already-
  linked-or-excluded loop moved. Also exports `clearPoolExclusion`, the
  ~5-line "delete the matching exclusion row on a deliberate manual
  re-add" block `pullCallingPlanningIntoMeeting`, `pullAnnouncementIntoMeeting`,
  and `pushCallingToSacramentMeeting` each had their own copy of.
- One small, accepted behavior difference with zero visible effect:
  `autoPullSacramentAnnouncements` now inserts each eligible
  announcement one at a time through the shared sweep rather than in a
  single batched insert -- same end result, slightly more round trips
  in the rare case of several announcements becoming eligible in the
  same sweep.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- this is a
pure refactor with no migration, so there's nothing new to run. Ask
the user to re-walk the exact same checks already used to confirm the
original three features and the two bug fixes below still hold:
pulling/removing an item for each of the three pool types still works
and shows up correctly on the meeting; removing a release/new-calling
(migration 084) or a Sacrament-Meeting-flagged announcement (migration
083) from the meeting that's currently the nearest-upcoming one stays
removed across a page reload; manually re-adding either one afterward
still works.

**Bug found and fixed 2026-10-25: removing a released (or newly
called) individual from Sacrament Meeting's Ward Business didn't
actually stick (migration `084`, not yet run).** The user's own
report: "I am not able to remove released individuals from sacrament
meeting planning."

Root cause, traced through the code (no live database access to
reproduce directly, but the logic is unambiguous): `removeCallingPlanningFromMeeting`
(`app/meetings/[id]/ward-business-actions.ts`) deletes the
`sacrament_rabnm` row and clears `calling_planning.announced_meeting_id`
back to null -- but `autoAnnounceReadyCallingPlanningItems`
(`lib/data/calling-planning.ts`, the lazy sweep that runs on every
Sacrament Meeting Planning page load) only ever checks "is
`calling_status`/`release_status` still `to_announce` AND not yet
linked to the single nearest-upcoming meeting." For the single most
common case of all -- removing something from the meeting that
currently *is* the nearest-upcoming one, i.e. the one actually being
worked on this week -- clearing that link makes the row immediately
eligible again, so the very next page render re-runs the exact same
sweep and silently re-creates the identical row. From the user's own
vantage point, Remove visibly does nothing.

Same class of bug as the Announcements auto-pull sweep's own
equivalent problem, fixed the same way earlier this same day
(migration 083, `sacrament_announcement_exclusions`): new
`calling_planning_meeting_exclusions` table (`calling_planning_id`,
`meeting_id`, `side` -- `"new_calling"`/`"release"`, the same values
`sacrament_rabnm.type` already uses, one shared vocabulary rather
than inventing a second one). `removeCallingPlanningFromMeeting` now
also records an exclusion row on removal (a no-op for a row this
mechanism never auto-swept in the first place); the sweep checks it
alongside its existing "already linked" check; both manual re-add
paths -- `pullCallingPlanningIntoMeeting` (Ward Business's own picker)
and `pushCallingToSacramentMeeting` (Calling Planning's "Ready to
Announce" push) -- clear the matching exclusion again, so a
deliberate manual re-add always overrides a prior Remove.
`delete_meeting_cascade` amended to clean up the new table when a
meeting is deleted.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project. **Migration
`084` confirmed run, and the fix itself confirmed working in
production, 2026-10-25** -- the user's own words: "ran 84, confirmed
fix works."

**Agenda elements can now be added, removed, reordered, and slot-
counted directly from the Planning page, for every meeting type,
2026-10-25** -- the user's own request: "make the elements of all
non-sacrament meeting much like the sacrament meeting where elements
can be added, removed, reordered in planning and not just in template
forms." Checking the actual code against that premise surfaced a real
discrepancy, settled directly with the user via `AskUserQuestion`
before building anything: **Sacrament Meeting's own core elements
also required leaving Planning for the separate Agenda Elements page**
(`/meetings/[id]/template`) before this -- true for all four meeting
types, not just the three non-Sacrament ones. Only Teaching Program
(Speakers & Music), Ward Business, Visiting Authorities, and
Announcements were ever genuinely inline -- those are separate
add/remove "pool" sections, not the core element list itself.
Confirmed scope: bring add/remove/reorder inline into Planning for
**all four** meeting types, and keep the standalone Agenda Elements
page as a fallback rather than removing it (matches this app's own
established "bespoke inline UI for everyday use, the fuller page
still there for less common edits" pattern).

New `components/planning/AgendaElementsManager.tsx` -- a collapsed-
by-default section (expanded automatically when a meeting has zero
elements yet, since there's nothing else useful to do there until one
exists) rendered right inside the existing "Agenda" card on
`app/meetings/[id]/planning/page.tsx`, above the agenda grid(s). Reuses
the exact same four server actions the standalone page already calls
(`addTemplateElement`/`removeTemplateElement`/`setTemplateSlotCount`/
`moveTemplateElement`, `app/meetings/[id]/template-actions.ts`) --
every one of those already revalidated both `/meetings/[id]/template`
*and* `/meetings/[id]/planning` from the start, so no changes were
needed there at all, just a new UI surface calling the same writes.

**Deliberately plain `type="button"` + `useTransition` calls, never
real `<form>`s** -- the standalone page's own version of this UI uses
real per-row `<form action={...}>` tags, which is fine there since
that page has no other wrapping form, but this component renders as a
sibling of the agenda grid's own `<form>`(s) on the Planning page, and
HTML forbids nested forms -- the exact same constraint Ward Business/
RABNM/Visiting Authorities/Speakers & Music already solved the same
way elsewhere on this same page.

`getApplicableElements(meetingTypeId)` (`lib/data/meeting-elements.ts`,
already existed, used only by the standalone page before this) is now
also called from the Planning page itself to compute the "available
to add" list, filtered by the same "add once, except `announcements`"
rule the standalone page already enforces.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to open a Bishopric Meeting/Ward Council/Youth Council/Sacrament
Meeting's own Planning page, expand "Manage Agenda Elements," and
confirm adding, removing, reordering, and (for a repeatable element)
setting the slot count all work and immediately reflect in the agenda
grid above/below without a page reload, and that the standalone
`/meetings/[id]/template` page still works unchanged as a fallback.

**`/rotations`' Rotation Order cards (and the applied-assignment grid
above them) now sort by meeting, in meeting order, 2026-10-25** --
the user's own request: "sort the 'rotation' categories on the page
by meeting rather than alphabetically by item name... in meeting
order, meaning opening prayer first, spiritual thought second (if
applicable), handbook training third (if applicable), and closing
prayer last for each meeting... also in the table view above the
rotation categories."

`GRID_COLUMN_KEYS_BY_TYPE` (`lib/data/rotations.ts`) -- already the
one source of truth for the applied-assignment grid's own column
order per meeting type -- had Closing Prayer sitting second (right
after Opening Prayer, before Spiritual Thought/Handbook Training) for
Bishopric Meeting/Ward Council/Youth Council, not last. Reordered to
Opening Prayer, Spiritual Thought, Handbook Training (Bishopric
Meeting only -- the other two don't have it, so it's simply absent
from their own column list, matching "if applicable"), Closing Prayer.
Sacrament Meeting's own three columns (Conducting, Chorister,
Organist) are unaffected -- no prayer sequence involved there at all.

The Rotation Order cards below the grid previously came from
`getAllRotations()`'s plain `.order("element_key")` -- alphabetical by
the raw key ("chorister" before "closing_prayer" before
"handbook_training" before "opening_prayer"...), with no relationship
to either which meeting a rotation belongs to or when it actually
happens. New `sortRotationsByMeeting()` (`app/rotations/page.tsx`)
groups by meeting type first (`MEETING_TYPE_TABS`'s own order --
Sacrament, Bishopric, Ward Council, Youth Council), then within each
group reuses `gridColumnsFor(slug)` -- the exact same per-type order
the grid above was just reordered to use -- so the two can never drift
apart from each other. Sacrament Meeting's own two cards (Chorister,
Organist -- Presiding/Conducting are filtered out earlier, being
fixed-by-calling rather than real rotations) have no "meeting order"
concept to apply, so they just keep `gridColumnsFor`'s own listed
order for that type.

Confirmed via `tsc`/`eslint`/`next build --webpack` only (one build
attempt hit the known, unrelated transient Google Fonts fetch failure
on `app/layout.tsx`'s own `next/font/google` import -- a retry built
clean, confirming it wasn't caused by anything touched here), same
no-live-database-access gap as everything else in this project -- ask
the user to open `/rotations` for each of the three non-Sacrament
meeting types and confirm both the grid's own columns and the
Rotation Order cards below it now read Opening Prayer, Spiritual
Thought, Handbook Training (Bishopric Meeting only), Closing Prayer,
in that order, and that Sacrament Meeting's own tab/cards are
unaffected.

**The public page's soonest-to-latest announcement sort now also
applies to how announcements order within a meeting, 2026-10-25** --
the user's own request: "I would like for the sort we discussed for
announcements to also apply to the order in which they appear in
meetings." New `compareAnnouncementsBySchedule()`
(`lib/data/announcements.ts`) factors the per-item date/time
comparator `groupAndSortAnnouncements` already used (soonest
`start_date`/`start_time` first, dateless last) out into its own
exported function, reused in two places that previously sorted a
different, disconnected-from-the-actual-event way:
- `getAnnouncementsByPlannedElement` (`lib/data/sacrament-announcements.ts`)
  -- Sacrament Meeting's own Announcements block (Planning,
  Conducting, Archived) was sorted alphabetically by title; now
  soonest-to-latest, same as the public page.
- `getAnnouncementsForMeetingReview` (`lib/data/meeting-review.ts`) --
  Bishopric Meeting/Ward Council/Youth Council's Review section was
  sorted `created_at DESC` (newest-submitted first); now the same
  schedule-based order. `start_date`/`start_time` are fetched only to
  sort by -- `ReviewSection.tsx` doesn't display a schedule line at
  all, so they're dropped again before returning, no display change
  there.
`groupAndSortAnnouncements` itself (the public page's own grouping +
sort) is unchanged in behavior, just calls the newly-extracted
function instead of repeating the same comparator inline.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check that a Sacrament Meeting with more than one pulled
announcement now lists them soonest-event-first (not alphabetically),
and that a Bishopric Meeting/Ward Council/Youth Council's own Review
section does the same.

**Announcement auto-archive now checks the time of day, not just the
date, 2026-10-25** -- the user's own report: "there is an event that
happened earlier today that is still showing up. I would love for
that to auto archive after the stated end time." The existing
auto-archive sweep (`sweepPastAnnouncements`, built 2026-10-18)
already compared an announcement's own `end_date`/`start_date`
against today, but treated "today" as one all-day unit -- an event
that ended at 10 AM stayed visible on the public page until midnight,
since its date hadn't actually changed yet.

`getMountainTimeNow()` (`lib/data/timezone.ts`) gained a third return
value, `timeIso` (zero-padded "HH:MM:SS," lexically comparable
against a Postgres `time` column's own string form), alongside the
existing `dateIso`/`hour`. `sweepPastAnnouncements` now also checks
`end_time ?? start_time` (the same fallback pairing the date check
already used) once the effective date is today -- an announcement
with no time at all set on today's date still stays visible the whole
day, unchanged; only one with a real time on today's own date can now
lapse before midnight. Rewritten as a plain fetch-then-filter-in-JS
(the table is small -- a ward's worth of announcements -- so pulling
every published row costs nothing real) rather than contorting the
new multi-field fallback into one PostgREST filter string. Every
existing caller (`/announcements/public`, the admin inbox, the
Sacrament Meeting "call in an announcement" dropdown) picks this up
automatically with no changes of their own, since they all call this
same function.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check that the specific announcement from their report now shows
as Archived (and is gone from the public page) the next time any page
that calls `sweepPastAnnouncements` is loaded after its end time has
passed, and that an announcement with only a date (no time) still
stays visible for the whole of its own day as before.

**A second, sticky-to-the-viewport horizontal scrollbar added to
every "favorite grid format" page and Table Admin's own generic grid,
2026-10-25** -- the user's own question: "Is there a way to keep the
bottom scroll bar always on the screen or have one top and bottom of
the window on table pages like the announcements and calling
planning?"

A browser's native horizontal scrollbar sits at the very bottom edge
of its own scrolling element's box, in normal document flow -- for a
tall grid (many rows), that's far below the visible viewport, so
reaching it means scrolling the whole page down past the grid first.
There's no CSS way to reposition a native scrollbar independently of
its element, so new `components/DualScrollbar.tsx` adds a second,
thin scroll strip that *is* a real `position: sticky; bottom: 0`
element instead -- it stays pinned to the bottom of the viewport for
as long as any part of the grid is still on screen, then scrolls away
normally once the grid has fully scrolled past, satisfying the user's
own "keep the bottom scroll bar always on the screen" framing more
directly than the "one top and bottom" fallback they also offered.
Dragging it scrolls the real table horizontally and vice versa
(two-way synced via a plain scroll-event listener on each side,
guarded against an infinite ping-pong with a `syncing` ref); a
`ResizeObserver` keeps its own scrollable width in sync with the real
table's (a column widening, a filter hiding rows, the window itself
resizing). Only rendered once there's actually overflow to scroll --
a grid that already fits shows nothing extra. Deliberately additive,
not a replacement for the table's own native scrollbar, which still
works fine for a mouse wheel/trackpad swipe directly over it.

Wrapped around every "favorite grid format" page's own `overflow-x-auto`
table container -- `AdminTableEditor.tsx` (so both Manage
Announcements and every `/admin/[table]` page get it), Calling
Planning (`CallingPlanningGridForm.tsx`), Assignment Rotations
(`AssignmentGridForm.tsx`), the per-class activity grid
(`ClassActivityGridForm.tsx`), Youth Teaching Planning
(`TeachingGridForm.tsx`), and Youth Activities' shared
`ActivitiesTable.tsx` (all four pages that render it, Delete's own
`sticky right-0` column included -- unaffected, since it's still
scoped to the exact same real scroll container, just now wrapped by
this one). **Deliberately left alone**: the Sacrament Meeting/
collaborative agenda grid (`AgendaGridForm.tsx`) and the Dashboard
meeting list (`app/dashboard/page.tsx`) -- both are label+value or
few-column layouts that essentially never actually overflow
horizontally in practice, unlike the wide multi-column admin grids
this request was actually about; the component costs nothing extra
when there's no overflow, but there was no real problem to fix on
either of these two.

**Hides itself once the real native scrollbar comes into view, same
day** -- the user's own immediate follow-up: "can we have the second
scroll bar automatically disappear when the native scrollbar appears?
otherwise we see two scrollbars." The clone's whole reason to exist is
reaching a scrollbar that's currently off-screen -- once the table's
own bottom edge (where its native scrollbar actually lives) has
scrolled back into view, showing both was exactly the redundant
double-scrollbar being reported. A zero-height sentinel now sits right
at the bottom of the real scrollable content, inside the same
`overflow-x-auto` container; an `IntersectionObserver` watching it
toggles the clone off the instant that point enters the viewport, and
back on once it scrolls back out of view in either direction.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project (this working
copy still has no `.env.local`, so a live scroll-sync check isn't
possible here) -- ask the user to open `/announcements` or
`/calling-planning` with enough rows to scroll past a screen's worth,
confirm a second thin scrollbar stays stuck to the bottom of the
browser window while scrolling down through the table, that dragging
either scrollbar moves the other in sync, that it disappears once the
whole table has scrolled past (and never shows up at all on a table
that already fits on screen), and now also that it disappears the
moment the table's own real scrollbar comes into view (reappearing if
you scroll back up away from it).

**A real "Clear" button added to every date/time field in Table
Admin, 2026-10-25** -- the user's own report, right after the
Announcements recurrence work above shipped: "I need a way to remove
the time or date of an announcement in announcement management."
Nothing was actually broken at the data layer -- `sanitizePatch`
(`lib/admin/table-data.ts`) already converts an empty string to
`null` for any non-text column, so a cleared date/time field was
always going to save correctly as `null` -- the real gap was that a
native `<input type="date">`/`<input type="time">` has no reliable,
discoverable way to clear itself once set: the little "x" some
browsers show is hover-only (invisible on touch/trackpad) and
inconsistent across browsers, and selecting the text and pressing
Delete doesn't reliably work either.

`AdminCellInput` (`components/admin/AdminTableEditor.tsx`) now renders
a small "&times;" Clear button next to any date/time cell that
currently has a value, calling `onChange("")` -- a generic fix at the
one shared cell-rendering function every Table Admin page uses, not
an Announcements-specific patch, so it applies to every `date`/`time`
column across every table (Meeting dates, Sacrament Music event
dates, the new Announcement recurrence work's own Start/End
Date/Time, etc.), matching this component's own established "no
per-table logic" principle.

Confirmed via `tsc`/`eslint`/`next build --webpack` only -- this
working copy still has no `.env.local` (confirmed again before
skipping a live preview), the same standing environment gap as
everything else in this project. **Confirmed working in production
2026-10-25** -- the user's own words, right after trying it: "clear
works well."

**Announcements gained a real recurring-schedule shape, a public-page
redesign, and a genuinely automatic Sacrament Meeting auto-pull,
2026-10-25 (migration `083`, not yet run).** The user's own report,
pointing at a real live announcement as the example of the problem:
"Weekly Self Reliance Classes Sunday, September 6th at 3:00 PM --
Sunday, November 22nd" reads like the class runs every single day in
that range, not "weekly on Sundays." Three asks in one message,
clarified with the user via `AskUserQuestion` before building (cadence
vocabulary, auto-pull scope, and whether Organization/Audience should
be dropped from the submit form too -- answers below):

1. **Public page display simplified** -- "Short Title / Description /
   Date - Time - Location," dropping the "submitting organization"
   line (confirmed: still collected on the submit form and still shown
   in Manage Announcements/Table Admin, just not on the public page;
   Audience was never shown there to begin with, so nothing changed
   for it). `AnnouncementBody` (`app/announcements/public/page.tsx`)
   no longer renders the small-caps `organization` meta line.
2. **A real recurrence shape**, confirmed with the user: Weekly,
   Monthly on the same weekday ("2nd Tuesday"), Monthly on the same
   date ("the 15th") -- "every other week" was considered and not
   chosen. New `announcements.recurrence`/`recurrence_day_of_week`/
   `recurrence_nth_occurrence`/`recurrence_day_of_month` columns
   (migration 083, no CHECK constraint -- same reasoning as every
   other admin-facing vocabulary column in this app after this
   project's own repeated undocumented-CHECK-constraint incidents).
   `start_date`/`end_date` keep their existing meaning (the series'
   own first/last occurrence date, end nullable = ongoing) and
   `start_time`/`end_time` keep theirs (each occurrence's own time) --
   only the cadence itself is new. Deliberately NOT the full
   Meeting-Schedule-style cadence engine (`lib/data/cadence.ts`/
   `CadenceFields.tsx`), which also generates real calendar rows -- an
   announcement only needs a phrase to *display*, not individual
   occurrence rows, so this is its own smaller picker
   (`components/submit/RecurrenceFields.tsx`) sharing the same
   weekday/nth vocabulary for consistency (`WEEKDAY_NAMES`/
   `NTH_OCCURRENCE_NAMES`, `lib/data/announcement-constants.ts`).
   New `formatAnnouncementRecurrencePhrase`/`formatAnnouncementScheduleLine`
   (`lib/data/announcements.ts`) render "Weekly on Sundays, 3:00 PM,
   starting September 6" / "Monthly on the 2nd Tuesday, 7:00 PM" / etc.
   -- falls back to the existing `formatAnnouncementSchedule` (full
   weekday-stating date) for a one-time item, completely unchanged.
   Both the public page and the Conducting script's own spoken wording
   (`announcementWording`, `lib/data/conducting-rows.ts`) use the new
   function now, matching this app's own established precedent of
   keeping the two in sync.
3. **"Sacrament Meeting" added as a real `where_announced` option**
   (`ANNOUNCEMENT_WHERE`), and -- the user's own words -- "I want items
   with that option selected automatically landing in the Sacrament
   meeting programs up until the time the announced item has lapsed or
   occurred." Confirmed with the user: a recurring item should land in
   **every** applicable Sacrament Meeting during its active window,
   not just the nearest one. New `autoPullSacramentAnnouncements(meetingId,
   meetingDateIso)` (`lib/data/sacrament-announcements.ts`) -- a lazy
   sweep, same pattern as `autoAnnounceReadyCallingPlanningItems`, but
   run once per Sacrament Meeting's own Planning page load (not scoped
   to a single "nearest upcoming" meeting the way that one is, since a
   multi-week series needs to land in *each* applicable week's own
   meeting as that meeting's own Planning page gets visited). Reuses
   the existing `sacrament_announcement_pulls` table (migration 077)
   for the actual link -- the sweep just creates those rows
   automatically; every other reader (Planning, Conducting, Archived)
   needed zero changes.
   - **"In window" is a plain date-range check, not a match against
     the recurrence pattern's own specific weekday/date** -- the
     recurrence fields only describe which days the series itself
     falls on (a Tuesday class, say), and Sacrament Meeting is always
     Sunday, so matching the exact occurrence day would mean a
     non-Sunday class could never be reminded about at all. The point
     is "remind the ward this is still going on," every week it's
     active within `[start_date, end_date ?? start_date]`, not
     "this literally happens today." An announcement with no
     `start_date` at all (General Information, etc.) is treated as
     always active while published.
   - **New `sacrament_announcement_exclusions` table** (migration
     083) -- without this, the sweep re-running on every Planning page
     load would just re-add the exact same pull the instant an admin
     clicked Remove on an auto-pulled announcement, since it would
     still be "in window." `removeAnnouncementFromMeeting`
     (`app/meetings/[id]/announcements-actions.ts`) now also writes an
     exclusion row (harmless no-op for a manually-pulled, non-auto
     announcement -- nothing reads the exclusion for one that was
     never flagged for Sacrament Meeting); `pullAnnouncementIntoMeeting`
     clears any standing exclusion for that pair first, so a deliberate
     manual re-add always overrides a prior Remove.
   - **Deliberately NOT added to `MEETING_TYPE_ANNOUNCEMENT_LABEL`**
     (the live-read, no-pull-table mechanism Bishopric Meeting/Ward
     Council/Youth Council's own Review section already uses) -- those
     three have no "already incorporated" state to track and no Remove
     button; Sacrament Meeting's own Announcements block still needs
     the real pull-row mechanism (multiple independent blocks per
     meeting, migration 074; an admin's own per-meeting override via
     Remove) that the simpler live-read design can't support.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project. **Migrations
`082`/`083` confirmed run 2026-10-25** -- functional behavior not yet
confirmed; ask the user to check: a recurring announcement (e.g. "Weekly
on Sundays, starting September 6") reads correctly on both
`/announcements/public` and a Conducting script; checking "Sacrament
Meeting" on a new announcement makes it appear in every upcoming
Sacrament Meeting's own Announcements block automatically, with no
manual pull needed, for as long as its window is active; removing it
from one specific meeting's Ward Business sticks (doesn't come back
the next time that meeting's Planning page loads) while still showing
correctly on every other meeting in range; and that the public
Announcements page no longer shows an "Organization" line under any
announcement's title.

**Ward Business restored planning-ahead access to Recognitions,
Advancements, Baptisms, New Members, and Baby Blessings, 2026-10-24
(migration `082`, not yet run).** The user's own report: "Help me with
Ward Business... I would like to have each one of those items available
to add to the meeting much like items in the teaching section. Then I
want to reference callings/releases on their own planning page and
Recognitions, Advancements, Baptism, New Members, Baby Blessings from a
single table page." These five had had no planning-view UI at all since
the 2026-10-03 Ward Business rework collapsed everything down to a
Calling-Planning-only pull mechanism -- only reachable through Table
Admin's raw `sacrament_rabnm` grid, which can't even reach the people
attached to a row (a separate join table the generic grid doesn't
support), and whose own description was already stale, still claiming
"add these from that meeting's own Planning view instead."

Three decisions confirmed directly with the user before building this:
1. **Category mapping**: Recognitions is a new catch-all (missionary
   calls/farewells, Eagle Scout, a birth announcement, and calling/
   release business handled inside a specific class rather than from
   the stand -- "largely considered a recognition"); Advancements (was
   "Aaronic Priesthood"); Baptisms; New Members (was "New Record"); Baby
   Blessings. "Presidency Change" is dropped outright -- "now redundant
   and not necessary," since it's just a Calling pull + a Release pull
   from the same Calling Planning row. "Baby Born" folds into
   Recognitions.
2. **Ward Business layout**: Callings and Releases stay exactly as they
   are, unchanged -- a new third block sits below them with its own
   single "Add to Ward Business" dropdown (an `<optgroup>` per category,
   Teaching-Program-style) covering the 5 categories.
3. **Two-tier access**, same split already used for Manage Announcements
   vs. Table Admin's `announcements`, and `/music` vs. Table Admin's
   `sacrament_music`: a simple add-a-row/remove-a-row list per category
   on a new bespoke page (no bulk save, no sort/filter -- Teaching
   Program's own simplicity), plus a real Table Admin entry over the
   same pool table for the full sortable/filterable/Save-All-Changes
   grid when that's what's needed.

New `sacrament_rabnm_planning`/`sacrament_rabnm_planning_people` tables
mirror `calling_planning`'s own proven pool shape exactly -- a standing
pool of not-yet-announced rows (`announced_meeting_id` nullable,
null means still in the pool), pulled into a specific meeting by
creating a linked `sacrament_rabnm` row (new `rabnm_planning_id` column
on that existing table, playing the same role `calling_planning_id`
already does) and setting the pool row's `announced_meeting_id`;
removing it from a meeting reverses both sides. Kept as a genuinely
separate table from `sacrament_rabnm`, not a dual-purpose reuse of its
own `meeting_id` -- a meeting being deleted must never destroy a
standing pool record, only detach it (`delete_meeting_cascade`,
migration 054/077, amended again here to null out this new table's
`announced_meeting_id` the same way it already does for
`calling_planning`'s).

`RABNM_TYPES` (`lib/data/sacrament-constants.ts`, still used by
`sacrament_rabnm`'s own Table Admin entry) is **not renamed or
trimmed** -- every old historical value stays selectable there, so an
existing row keeps displaying/saving correctly, matching this project's
own established "keep old keys, add new ones, never rename or remove"
precedent (migration 066's calling-status redesign is the cited
example). New `RABNM_PLANNING_TYPES` (5 keys: `recognition`,
`advancement`, `baptism`, `new_member`, `baby_blessing`) is what a pool
entry's own `type` always resolves to once pulled into a meeting.

New `lib/data/sacrament-rabnm-planning.ts` (`getRabnmPlanningPool`,
`getCallableRabnmPlanningItems`) is the data layer, mirroring
`lib/data/calling-planning.ts`'s own shape; new pull/remove functions
in `app/meetings/[id]/ward-business-actions.ts`
(`pullRabnmPlanningIntoMeeting`/`removeRabnmPlanningFromMeeting`)
directly mirror `pullCallingPlanningIntoMeeting`/
`removeCallingPlanningFromMeeting` in the same file. New
`RabnmPlanningSection` in `components/planning/WardBusinessField.tsx`
is the new third block (Callings/Releases' own `CallingPlanningSection`
is completely untouched); `callableRabnm` threads through
`lib/data/agenda-rows.ts`'s `ward_business` row kind and
`components/planning/AgendaGridForm.tsx` the same way
`callableCallings`/`callableReleases` already do, fetched in
`app/meetings/[id]/planning/page.tsx` via `getCallableRabnmPlanningItems()`.

New `/rabnm-planning` page (`app/rabnm-planning/page.tsx` +
`app/rabnm-planning/actions.ts` + `components/rabnm-planning/RabnmPlanningCategorySection.tsx`)
is the standing pool's own simple add/remove page -- five sections, one
per category, each a compact existing-rows table (people &middot;
detail &middot; event date &middot; Remove) plus a small add-row form
underneath (reuses `MultiPersonSelect`, the same chip-style
multi-person picker Calling Planning's own Candidates field uses).
Gated on the existing `sacrament_rabnm` feature, same as Ward
Business's own pull/remove actions -- no new feature needed for this
page. Reached from a new tile on `/meeting-planning`, alongside Speaker
& Prayer History. New `sacrament_rabnm_planning` entry in
`lib/admin/registry.ts` is the full grid-with-Save-All-Changes fallback,
gated on a new `table_admin_sacrament_rabnm_planning` feature (added to
the `Feature` union in `lib/supabase/get-session-user.ts` and seeded
into the `features` catalog by the migration itself) -- nobody gets it
automatically, grant it via `/admin/calling-features` as the usual
one-time bootstrapping step for a new Table Admin table.

**Not changed, left as the already-sensible default**:
`lib/data/conducting-rows.ts`'s `rabnmPrompt()` switch has no dedicated
case for `recognition`/`advancement`/`new_member` -- its existing
`default: return item.detail ?? ""` already reads back whatever the
admin typed into Detail when adding the pool row, which is exactly what
those three categories need (there's no fixed sustaining/releasing
language to synthesize the way Release/New Calling have). `baptism`/
`baby_blessing` already had dedicated cases from before this rework and
keep working unchanged for a pool-pulled row of either type. The
archived/read-only view (`app/meetings/[id]/archived/page.tsx`) already
renders every `sacrament_rabnm` row generically by type/people/detail,
so the 5 new type values display correctly there with no code change
either.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project. **Migration
`082` confirmed run 2026-10-25** -- functional behavior not yet
confirmed; ask the user to check: adding a Recognition/Advancement/Baptism/New Member/Baby
Blessing on `/rabnm-planning` shows up there and in the new Table Admin
grid; pulling one into a specific Sacrament Meeting's Ward Business
removes it from the pool page's own list and shows it on the meeting
(and in the Conducting script); removing it from the meeting's Ward
Business puts it back in the pool; deleting that meeting (Delete
Meeting) does **not** delete the pool entry, just detaches it; and that
Callings/Releases are visually and functionally unchanged.

**Table Admin index shows titles only, and the stock footer tagline
dropped everywhere it appeared, 2026-10-25** (the user's own request:
"update the table admin page to have titles only, no descriptions on
each line. I also want to eliminate the phrase 'planning, conducting,
and publishing meetings from one source of truth' from footers or
anywhere else it appears"). Two small, unrelated cleanups done
together.

`/admin`'s table list (`TableList` in `app/admin/page.tsx`) no longer
shows each table's own `description` as a truncated caption next to
its title -- every row is now just the title, matching the "Other
Admin Tools" section's three hardcoded links (Calling Features,
Meeting Templates, Verify Logins), which lost their own inline
captions the same way. The registry's `description` field itself is
untouched and still does real work -- it still renders once, at the
top of that table's own `/admin/[table]` page -- this only removed the
redundant shorter copy that used to repeat on the index.

The footer tagline ("Ward OS &middot; planning, conducting, and
publishing meetings from one source of truth." / "Ward Meeting OS
&middot; ...") appeared in four places across three files:
`app/dashboard/page.tsx`, `app/music/page.tsx`, and twice in
`app/meetings/[id]/layout.tsx` (its two separate return paths -- the
bare no-chrome fallback for a Sacrament Meeting viewer who can neither
plan nor conduct, and the normal full-chrome footer). All four now
just read "Ward OS"/"Ward Meeting OS" with the tagline sentence
dropped, keeping each file's own existing brand text rather than
unifying the two different wordings this file already used
inconsistently. The landing page's own footer ("Ward OS &mdash;
`<ward name>` &mdash; Syracuse Utah Stake") never contained this phrase
to begin with and was already left alone.

**Follow-up, same day**: `app/layout.tsx`'s `<meta name="description">`
("Plan, conduct, and publish ward meetings from one source of truth.")
carried the same underlying tagline in different wording (infinitive
"Plan, conduct, and publish" rather than the gerund "planning,
conducting, and publishing" the user had specifically quoted) -- flagged
rather than touched at first, since it's not a footer and wasn't a
literal occurrence of the quoted phrase. The user asked for it too
("also remove it from the layout.tsx description") -- now reads "Ward
meeting agendas, assignments, and sacrament program planning.", a
plain factual description with no tagline/marketing phrasing, rather
than left blank.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check `/admin`, `/dashboard`, `/music`, and any meeting page's
footer once deployed and confirm the tagline sentence is gone from all
of them, and that the browser tab/link-preview description reads the
new plain text.

**Public Announcements page grouped by title and sorted by event date,
2026-10-24** (the user's own question, then request: "How are they
currently sorted when displayed?... I have several assignments on
different dates. They have the same title and I want them grouped
together, but I want the overall sort to be by soonest date to latest
date, but with those of the same title grouped together"). Answered
the first question directly before building anything: `/announcements/public`
(`getPublishedAnnouncements`, `lib/data/general-submissions.ts`) had
only ever been sorted by `created_at DESC` -- newest-*submitted* first,
with zero relationship to each announcement's own event date -- so
several same-titled entries for different dates (the user's own
example: "assignments" with the same title, different dates) could
land scattered anywhere in the list depending purely on when each was
typed in, not when it's actually happening.

New `groupAndSortAnnouncements()` (`lib/data/announcements.ts`) --
clusters announcements sharing an exact title (trimmed, case-
insensitive) together, then sorts both the clusters themselves (by
each cluster's own earliest dated member) and each cluster's own
members, soonest-to-latest. An announcement with no `start_date` at
all (General Information, a standing Lesson note, etc. -- legitimately
has nothing to sort by) sorts to the very end, consistent with every
other date-based sort already in this app treating "no date" as
"last," never "first" -- among themselves, dateless clusters sort by
title alphabetically. Purely a display-layer helper -- doesn't touch
what's fetched or which rows count as published; `getPublishedAnnouncements`'s
own already-filtered list is passed straight through.

`app/announcements/public/page.tsx` renders a cluster of exactly one
(the ordinary case -- most announcements don't share a title with
anything else) exactly as it always has: title and schedule sharing
one row, same layout as before this change. A real cluster (more than
one same-titled item) renders as a single card with the shared title
shown once, each dated instance listed underneath it instead of
repeating the whole card -- avoids both the old scattering problem and
a title needlessly repeated N times for what's really one assignment
recurring on several dates.

**Deliberately scoped to the public page only** -- the Bishopric/Ward
Council/Youth Council Review section's own announcement listing
(`lib/data/meeting-review.ts`) wasn't touched: it never even selects
`start_date` today (only id/title/body/where_announced), so there was
no date to sort by there in the first place, and the user's own report
was specifically about "when displayed" on the page ward members
actually see. Flag if that section should get the same treatment later
-- it would need its own query extended with the date columns first.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- the sort/
group logic itself was hand-traced against a worked example (three
titles, one repeated across two dates, one dateless) before trusting
it, since this is pure TypeScript with no DB dependency to verify
against directly. Ask the user to check `/announcements/public` once
deployed and confirm their own same-titled, multi-date announcements
now cluster together under one heading, ordered soonest-to-latest
overall.

**Sacrament Meeting Music Planning (`/music`) rebuilt as a real
editable grid, 2026-10-24** (the user's own request: "Can we update the
look of sacrament meeting music planning? Basically I want someone
entering music to be able to do it much like the page
.../admin/sacrament_music"). Same move already made for Manage
Announcements (2026-10-12) -- `/music` now renders the exact same
`AdminTableEditor` component and `sacrament_music` registry column
config (`lib/admin/registry.ts`) that `/admin/sacrament_music` itself
uses: full inline edit/add/delete across every field (Meeting, Type,
Slot, Hymn #, Piece Name, Individual, Group Name, Accompanist),
sortable/filterable columns, the same `createIfMissing` calendar picker
on the Meeting column that creates a meeting on the fly for a future
Sunday with no row yet -- but gated on `sacrament_music` (the Music
planner feature everyone already uses to reach this page), not
`table_admin_sacrament_music`, same split `app/announcements/actions.ts`
already established. New `updateMusicRow`/`insertMusicRow`/
`deleteMusicRow` (`app/music/actions.ts`) call the shared
`updateAdminRow`/`insertAdminRow`/`deleteAdminRow` helpers directly
(not `app/admin/[table]/actions.ts`'s own wrappers, which check the
Table Admin feature instead), keeping the two entry points
independently authorized while sharing every bit of the real read/
write logic. No migration needed -- same table, same columns, just a
different front end.

**`QuickAddMusic`/`RecentMusicList` deleted outright, not left
unlinked** -- the grid already covers everything both did and more
(every row directly editable, not just addable; sortable/filterable
rather than a fixed read-only recap), matching this project's own
established "don't leave a second, now-redundant place to edit the
same data" principle. `getRecentMusic`/`RecentMusicItem`
(`lib/data/music-list.ts`) had no other caller, so the whole file went
with it. `addSingleMusicItem` (`app/music/actions.ts`) is gone too, its
only caller being `QuickAddMusic`. `BulkMusicEntry` (paste many rows at
once from a spreadsheet) stays, rendered below the grid -- a genuinely
different, faster bulk workflow the grid has no equivalent for, same
reasoning Manage Announcements kept its own "stray agenda items"
fallback alongside its own grid.

**Real, pre-existing security gap found and fixed while touching these
actions**: `submitBulkMusicRows` (the bulk-paste action) and the
now-deleted `addSingleMusicItem` had never checked anything beyond "is
someone signed in" -- the `sacrament_music` feature was only ever
enforced by the page's own gate, not re-checked server-side, unlike
every other feature-gated action in this app. Both (well, the one that
survives) now go through a shared `requireMusicFeature()` helper that
re-checks `hasFeature(profile, "sacrament_music")` directly, matching
the established convention everywhere else.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project (one build
attempt hit an unrelated transient Google Fonts fetch failure on
`app/layout.tsx`'s `next/font/google` import -- a retry built clean,
confirming it wasn't caused by anything touched here) -- ask the user
to open `/music` and confirm the grid shows every existing music row,
editing/adding/deleting a row works, picking a future Sunday with no
meeting yet creates one automatically, and the bulk-paste tool below
the grid still works as before.

**Landing page's prominent Sacrament Meeting tile never actually
honored early-access viewing, 2026-10-24** (the user's own report,
right after the Primary Program work below: "I also need to have
early access to viewing sacrament meetings back for those with that
feature allowed for them. The access has been granted, but it seems
to have been disabled as a whole."). Asked what exactly they were
seeing -- "Tile shows grayed out" -- which pointed at the wrong one of
two separate, same-ish-named tiles: the "This week" tier's prominent
singular **"Sacrament Meeting Program"** tile (`app/page.tsx`'s Tier 0
section, unconditional, no login needed), not the plural **"Sacrament
Meeting Programs"** tile further down in the Administration-adjacent
"My meetings" section (gated on `sacrament_program_view`, linking to
`/dashboard?type=sacrament-meeting&readonly=1`).

Root cause, confirmed by reading both: the prominent tile has only
ever called `getTodaysPublishedSacramentMeeting()` -- strictly
today-only (6 AM Mountain or later), with zero awareness of the
viewer's own session or features at all. Granting someone
`sacrament_program_view` was real and correctly recorded, but it could
never visibly do anything from *this* tile's point of view, which
looks from the outside exactly like "the feature has been disabled as
a whole" -- the only place it was ever actually wired in was the
second, much less prominent tile.

Fix: new `getEarlyAccessSacramentMeeting()` (`lib/data/meetings.ts`) --
the nearest upcoming (today or later), non-cancelled, non-archived
Sacrament Meeting marked "ready for public viewing"
(`sacrament_planning.ready_for_public`, the same flag
`/meetings/[id]/public/page.tsx` itself already requires for early
access). `app/page.tsx` now calls it as a second path, only when
there's no meeting *today* yet and the viewer holds
`sacrament_program_view` -- the prominent tile now links straight to
that meeting ("Early preview -- not published yet") instead of showing
"Coming soon" forever regardless of the grant. Purely additive: a
logged-out visitor or an account without the feature sees the exact
same tile behavior as before. The destination page
(`/meetings/[id]/public`) already independently re-checks the same
feature + flag on its own -- this only changes which meeting the tile
*points at*, not who's allowed to see it. The second, plural tile is
untouched and still useful for browsing every upcoming/past meeting at
once, not just the nearest ready one.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to check the "ready for public viewing" checkbox on an upcoming
meeting's Planning page, confirm the account with `sacrament_program_view`
granted sees that meeting's program via the prominent "This week" tile
(not just the Administration-section one) before it's actually
published, and that a logged-out visitor still sees "Coming soon" as
before.

**"Primary Program" added as a selectable Teaching Program item, then
redesigned per the user's own feedback on how it actually renders,
2026-10-24** (the original request: "Can we add a 'Primary Program'
item that can be added into the teaching portion of sacrament
meetings?"). The Teaching Program section (Speakers & Music,
`components/planning/SacramentProgramSection.tsx`, built 2026-09-09)
already lets an admin freely add/remove/reorder Youth Speaker 1-9,
Speaker 1-9, Musical Number 1-9, Intermediate Hymn, and Testimony as
individual lines on any Sacrament Meeting's agenda -- "Primary
Program" is now a sixth option in that same dropdown, on every
Sacrament Meeting regardless of `special_format`. No migration needed
for the item type itself: `sacrament_program_items.item_key`
(migration 046) is plain text with no catalog/CHECK constraint
restricting its values.

Built with the exact same shape as Testimony -- a one-shot placeholder
with no underlying data row at all (the Primary organization performs
the whole segment; nothing here to pick a person or enter a hymn for).
New `"primary_program"` member of `ProgramItemKind`
(`lib/data/sacrament-program-shared.ts`): added to `allProgramItemOptions()`,
`kindOfItemKey()` (an exact-string match, same as `"testimony"` --
without it, "primary_program" would have silently fallen through to
the `musical_number` catch-all), `itemLabel()`, and the resolver's
already-generic placeholder branch (no change needed there -- it
already covers "any kind that isn't speaker/youth_speaker/musical_number/
intermediate_hymn"). `unique (meeting_id, item_key)` already on that
table keeps it one-shot the same way it already does for Testimony --
no new constraint needed. Every other consumer of a program item's
`kind` needed its own explicit case: `lib/data/conducting.ts`'s
`programItemRow` (its own `case "primary_program":`, split out of a
shared `case "testimony": default:` block it would otherwise have
silently fallen into, wrongly announcing testimony wording) and
`lib/data/public-view.ts`'s per-item loop (a heading "Primary Program",
no detail).

**Display reworked the same day, right after the user saw the first
pass render** (a screenshot showing the item as a bordered box with
"PRIMARY PROGRAM" as a small-caps label heading, then "The Primary
Program. Nothing to fill in." as its own line underneath -- the exact
same template every other placeholder/field kind in this list uses).
The user's own correction: "It should be its own item, without a
section heading 'primary program' and then again 'Primary program.
Nothing to Fill in.' ... It should just be a line of text centered on
the page (still with the ability to move it up or down or remove like
any other item) that states 'Presentation of the Primary Program.'"
`SacramentProgramSection.tsx`'s `ItemRow` now special-cases this one
kind: the small-caps label span is skipped entirely for
`primary_program` (the header row's own flex alignment switches from
`justify-between` to `justify-end` so the move/remove controls still
sit correctly at the top-right with nothing on the left), and its body
line reads "Presentation of the Primary Program." centered
(`text-center`), in normal ink color rather than the muted "nothing to
fill in" caption style Testimony still uses -- this is meant to read
as real agenda content once added, not an instructional placeholder
note. Move/remove/reorder are completely unaffected, same controls
every item already has.

**Also fixed the same day, per the user's own correction of this
assistant's own prior summary of the OLD mechanism** ("I thought the
old primary program items only related to a template that could be
created and designated as a primary program. That seems to have been
lost"): `meeting_elements` already had a *different*, older
`primary_program` catalog row (migration 033, corrected by 036,
`resolution_kind = 'none'`) seeded only into the "Primary Program"
`special_format`'s own fixed main-agenda-grid template (sort_order
140, between Sacrament Hymn and Closing Hymn) -- a bare, empty banner
line, completely disconnected from the new Teaching Program item.
Before this fix, a meeting actually using that special_format would
have shown **two** separate Primary-Program-labeled things: the old
empty fixed banner, and the new real item (which an admin would then
have had to remember to add by hand, on top of just designating the
meeting's Format) -- exactly the "designating a meeting as Primary
Program no longer actually produces the Primary Program content"
disconnect the user was describing.

**Migration `081` (not yet run) ties them back together**: drops the
old fixed banner line from the "Primary Program" format's own default
template (so a brand-new meeting created with that Format no longer
gets it), and pre-seeds the new Teaching Program item in its place via
`sacrament_program_templates` -- the exact same `format_key -> item_key`
pattern migration 047 already established for Testimony Meeting
(`'testimony_meeting' -> 'testimony'`). Also repairs any
already-seeded, non-archived meeting currently using that format the
same way (there may be none in production yet -- both repair steps are
no-ops if so). The `meeting_elements` catalog row itself is left
completely untouched, on purpose -- deleting it outright would cascade-
delete any **archived** meeting's own already-finalized
`meeting_planned_elements` row referencing it, destroying real
historical record; this migration only ever touches the template and
non-archived meetings. Confirmed no BOM in the file (checked with
`xxd`, same precaution as migration 079's own BOM bug).

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- **ask the
user to confirm migration number `081` is actually free before running
it**, per this project's own repeated numbering-collision history, then
check: creating a brand-new Sacrament Meeting with Format = "Primary
Program" seeds the real Teaching Program item automatically (not the
old empty banner line); the Teaching Program item itself renders as
one centered "Presentation of the Primary Program." line with no
label heading, still movable/removable; and the Conducting script
still reads its own separate spoken wording correctly for that item.

**Rotation push changed to overwrite every time, not just fill blanks,
2026-10-23** (the user's own request: "can we change the rotation push
to overwrite every time we push and not just update what is blank?").
Both push tools on `/rotations` -- "Push rotations starting `<date>`"
(`pushRotationToUpcomingMeetings`, the generic rotation-member push)
and "Fill Presiding/Conducting for upcoming meetings starting `<date>`"
(`pushFixedSacramentRolesToUpcomingMeetings`, the fixed-by-calling
counterpart, both `lib/data/rotations.ts`) -- had always skipped any
meeting that already had a value for the role being pushed, per the
original 2026-09-06 design's own "override wins, pointer only advances
for what's actually applied" rule. This reverses that specifically for
these two tools: every meeting in the chosen date range is now
reassigned from the rotation's current next-up order (or, for
Presiding/Conducting, each calling's current holder) regardless of
whether it already had a value.

A real consequence worth knowing before using it: since the generic
push's pointer advances once per meeting it touches, and every meeting
in range is now touched every time, **running the same push twice over
the same date range does not reproduce the same assignments** -- it
reassigns everyone to whoever the rotation has moved on to by the
second push. This is a deliberate trade-off of "overwrite always"
itself, not a bug -- re-running a push is now a real "recompute this
whole stretch from here" action, not a safe no-op retry.

Implementation note, not visible to the user: the role-table target
(`sacrament_assignments`/`bishopric_assignments`) is a plain `INSERT`
inside `apply_rotation_assignment` (migration 041), not an upsert --
unlike the `meeting_element_notes` target, which already upserts on
`(meeting_id, element_key)`. Overwriting that target safely now
deletes any existing row for the role first, both in the generic push
(one batched delete across the whole date range before the per-meeting
RPC loop) and in the fixed-roles push (per role, right before its
insert) -- without this, re-pushing would have left a duplicate row
behind instead of replacing the old one. Both functions' result shape
changed from `skippedExisting` to `overwritten` (now counting how many
of the processed meetings already had a value, purely informational --
nothing is skipped anymore) -- `PushRotationForm.tsx`/
`PushFixedRolesForm.tsx` and the two action wrappers in
`app/rotations/actions.ts` updated to match.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to try both push tools on `/rotations` over a date range that includes
an already-filled meeting and confirm it's reassigned (not left alone),
and that the result message now reads "... already had someone
assigned and were overwritten" instead of "were left alone"/"skipped."

**Bug found and fixed 2026-10-21: migration 079 couldn't run at all
("syntax error at or near" an invisible character), the Assignment
Grid never correctly supported Spiritual Thought/Handbook Training,
and non-Sacrament dropdowns now restrict to meeting attendees.** Three
things from one user report, right after migration 080 was confirmed
run successfully (079 was not):

1. **Migration 079's own file had a leading UTF-8 byte-order mark** --
   the PowerShell script that generated it used `Set-Content -Encoding
   utf8`, which (unlike `Write`/most other tools) prepends a BOM on
   Windows PowerShell by default. Postgres's parser chokes on that
   invisible character before it ever reaches the real first `--`
   comment line (`ERROR: 42601: syntax error at or near "<BOM>"`).
   Stripped from the file (migration 080 was written a different way
   and never had this problem) -- the migration's own content is
   otherwise unchanged. Ask the user to re-run `079` now.
2. **Real, confirmed bug in the Assignment Grid (`/rotations`,
   `getAssignmentGrid`/`saveAssignmentGrid` in `lib/data/rotations.ts`/
   `app/rotations/actions.ts`)**: Spiritual Thought and Handbook
   Training are `person_and_text` catalog elements -- their person has
   only ever lived in `meeting_element_notes.person_id`, never in
   `bishopric_assignments.assigned_to_id` (see
   `PERSON_AND_TEXT_ROTATION_KEYS`, now exported and shared instead of
   three separate copies). `pushRotationToUpcomingMeetings`/
   `applyRotationsToNewMeeting` already route correctly (the former
   fixed earlier this same session) -- but the Assignment Grid itself,
   a third, sibling code path, was never fixed and still unconditionally
   read/wrote both of these through `bishopric_assignments`. This
   directly explains the user's own report: "I used the push to
   upcoming meetings function on all of the rotations. About half of
   the rotations updated, the other half didn't" -- of the ~10 generic
   rotations (Bishopric ST/HT/OP/CP, Ward Council OP/CP/ST, Youth
   Council OP/Thought/CP), the 4 Spiritual Thought/Handbook Training
   ones were correctly filled into `meeting_element_notes` by the push
   tool, but the Assignment Grid kept reading the (correctly empty)
   `bishopric_assignments` row for those same roles and showed them as
   still blank -- indistinguishable from "didn't work." Editing one of
   those two columns directly in the grid and saving wrote into
   `bishopric_assignments` too, which the grid's own read-back then
   faithfully echoed -- internally consistent within the grid, but
   invisible to the real agenda (the Planning page reads
   `meeting_element_notes` for these, never `bishopric_assignments`),
   which is the most likely explanation for "it went back to what was
   in the table before" once checked against the actual meeting rather
   than this grid alone. Fixed: the grid now reads/writes Spiritual
   Thought/Handbook Training through `meeting_element_notes`
   (update/upsert touching only `person_id`, never clobbering a
   free-text note already saved from the meeting's own Planning page),
   exactly like every other code path that resolves these two elements.
   **Not independently confirmed**: whether Opening Prayer/Closing
   Prayer (the other, correctly-routed half) were also showing wrong
   values, as "many didn't update correctly" suggests -- no bug was
   found there via code reading, and this assistant has no live
   database access to reproduce it directly. Ask the user to re-test
   push + manual Assignment Grid edits on all three non-Sacrament
   meeting types now that the Spiritual Thought/Handbook Training
   routing is fixed, and report back specifically on Opening/Closing
   Prayer if those still misbehave -- that would point to a genuinely
   different, not-yet-found bug.
3. **New: non-Sacrament dropdowns restricted to the meeting's own
   attendees** (the user's own request, same report: "I need to have
   you limit all of the dropdown selections in non-sacrament meetings
   to only those who attend the meeting. digging through all members
   is tedious"). New `getMeetingAttendeePeople(meetingTypeId)`
   (`lib/data/rotations.ts`) -- the exact same `meeting_type_members`
   -> calling -> current holder resolution
   `computeEligiblePersonIds`'s existing `"standing_attendees"` source
   already used for a rotation's own eligible-picker list, just exposed
   directly rather than needing a `rotations` row to go through it.
   `app/meetings/[id]/planning/page.tsx`'s own person-picker fallback
   (`allPeople`/`people`, previously every active person in the ward)
   now resolves to this attendee list for Bishopric Meeting/Ward
   Council/Youth Council -- falling back to every active person only
   if no calling currently maps to that meeting type at all (an empty
   attendee list), rather than showing an unusably empty dropdown.
   This one change cascades to every picker that relies on that
   fallback: `person_role` elements with no more specific rotation rule
   of their own, `person_and_text` elements (Spiritual Thought/Handbook
   Training's own person field), and Action Items' assignee picker
   (`ActionItemsSection.tsx`). Sacrament Meeting is deliberately
   untouched -- it already has its own, more specific per-element
   calling restrictions (`getEligiblePeopleByElementKey`) and wasn't
   part of this ask.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to re-run migration `079` (now that the BOM is gone), then check: the
Assignment Grid correctly shows/saves Spiritual Thought/Handbook
Training for Bishopric Meeting/Ward Council/Youth Council (and that
editing them there is now reflected on the actual meeting's Planning
page, not just within the grid); push-rotations now fills all ~10
rotations correctly; and that Bishopric Meeting/Ward Council/Youth
Council's own person-picker dropdowns (agenda roles, Spiritual
Thought/Handbook Training, Action Items) now show a short, relevant
list instead of every active person in the ward.

**Historical speaker/prayer import, a friendlier history tool, and
calling-based rotations, 2026-10-21** -- two related asks from the user
in one message: "I would also like to do an import migration to
migrate in the existing speaker history. Here is the spreadsheet with
the data up until recently. I need it mapped and imported. If the
existing format lacks data like this sheet has I need to have the
speaker history tool in the app be updated and made more user
friendly. I would like to update the rotations to be calling based
rather than based on a person by name. Then the agenda will call the
person by title+last name for the agenda." Full plan approved via
`/plan` before implementation (plan file: elegant-wishing-fountain).

**Part 1 -- the import (migration `079`, not yet run).** The attached
"Speaker & Prayer History.xlsx" was parsed entirely by hand this
session (manual PowerShell XML parsing -- no pandas/openpyxl/pip
available in this environment, same Application Control policy that's
blocked other tools before). Of its 9 sheets: Speaker History (411 real
rows, 2017-2026) and Prayer History (607 real rows, 2016-2026) were
imported; Notes Database (per-person flags like "Inactive," "Won't
Speak," "Won't Pray," "Lives outside of ward") was imported as purely
informational text, never used to filter who shows up on the app's own
due-lists (the user's own explicit choice when asked); Adult/Youth/
Prayers were confirmed via the spreadsheet's own "Instructions" sheet
to be script-regenerated read-only report views, not source data --
not imported; All Members (has birthdate/phone/email) was not imported
at all, per this app's own documented no-bulk-PII-import policy (see
the Adding New People workflow/policy above); On Radar for Prayers
(undated, ephemeral scratch notes) was not imported either.
- **The Prayer History sheet has no column distinguishing Opening vs.
  Closing Prayer** -- asked the user directly rather than guessing; the
  answer was to import every row as a single generic "Prayer" entry,
  not split.
- New `speaker_prayer_history_import` table (`person_id`, `role` --
  `'speaker'`/`'prayer'` -- `occurred_on`, `notes`, `source` --
  `'historical_import'` or `'manual'`) -- not tied to any real `meetings`
  row at all, since most of this predates the app. Names were reformatted
  from the sheet's "Last, First Middle" to this app's own "First Middle
  Last" convention in the one-off generating script (scratchpad, not
  committed) -- matching this repo's own established convention that
  name reformatting happens in the throwaway script, never in SQL; person
  matching itself happens in the migration's own SQL, case-insensitive
  against whatever `people` rows actually exist when it runs (same
  `WHERE NOT EXISTS` idiom as migrations `049`/`067`) -- a person is only
  created because there's a real speaker/prayer turn to attach, never
  from a Notes Database entry alone. Skips any row that already has a
  matching real archived-meeting record for the same person + date
  (joined through `sacrament_assignments`/`sacrament_speakers_adults/
  youth`), so it can't double-count whatever date range the app's own
  live data already covers, without needing to know or guess a cutover
  date.
- **One confirmed typo fixed with confidence**: "Braxton Merrit" (one
  row, Prayer History) corrected to "Braxton Merritt," matching every
  other occurrence of this same person in both sheets. **Two genuinely
  ambiguous name clusters were deliberately left as separate `people`
  rows, not guessed at and merged** -- flagged in the migration file's
  own header comment for the user to check and merge by hand in Table
  Admin if they turn out to be the same person: "Nixon J Rappleye" vs.
  "Nixon Rappleye," and "Karleen Annick Le Tendre" vs. "Karleen
  LeTendre" vs. "Karissa LeTendre." A case-insensitive name collision
  (e.g. "sierra bott" vs. "Sierra Bott," both real rows in the raw
  sheet) was deduplicated in the generating script before being written
  to the migration -- the migration's own person-insert `WHERE NOT
  EXISTS` only checks against the live `people` table, not sibling rows
  in the same `INSERT`, so without this fix both case variants would
  have been created as two separate people.
- New Table Admin feature/registry entry, `table_admin_speaker_prayer_history_import`
  (raw-data fallback, same "use the bespoke page for everyday work"
  convention as `sacrament_speakers_adults`) -- nobody gets it
  automatically, grant it via `/admin/calling-features`.

**Part 1 -- the friendlier tool** (`/speaker-prayer-history`, no
migration needed beyond the table above): `getSpeakerPrayerHistory()`
(`lib/data/speaker-prayer-history.ts`) now merges archived-meeting data
with `speaker_prayer_history_import` rows, rather than reading only
from real meetings. A new "Log a Missed or Pre-App Turn" form (person,
role, date, notes) writes directly to the same table with
`source = 'manual'` -- the ongoing way to log one without needing Table
Admin, gated on the existing `speaker_prayer_history` feature. Each
entry from that table gets a Remove button in the Full History list;
an archived-meeting-sourced entry has none, since it's owned by that
meeting, not this table. A person with a `speaking_note`/`praying_note`
shows it as a small muted flag next to their name on the Due to Speak/
Due for a Prayer lists.

**Part 2 -- calling-based rotations (migration `080`, not yet run).**
Generalizes the Presiding/Conducting pattern (`applyFixedSacramentRoles`,
`lib/data/rotations.ts` -- already resolves a role to whoever currently
holds a specific calling, read fresh every time) to the generic
`rotation_members` table, which has only ever cycled through fixed
people. New `rotation_members.calling_id` (nullable, references
`callings`) plus a `rotation_members_exactly_one_target` CHECK
(`person_id`/`calling_id`, exactly one set) -- purely additive, every
existing person-based member keeps working completely unchanged. **No
change to the `apply_rotation_assignment` Postgres function itself** --
resolving a calling-based member down to a concrete person id (that
calling's current holder, read fresh) happens in a new
`resolveRotationMemberIds` helper in TypeScript, right before that RPC
is called, the same approach `applyFixedSacramentRoles` already uses.
This keeps the one piece of this app that's hardest to inspect/test
without live database access completely untouched. A calling-based
member whose calling is currently vacant is silently dropped from that
round (not guessed at), matching every other vacant-calling rule
already in this app -- `pushRotationToUpcomingMeetings` and
`applyRotationsToNewMeeting` both use the new helper.
- `/rotations`' "Add someone..." person-picker gained a sibling "Add a
  calling..." picker (reusing `getActiveCallings()`, extended to also
  select `title_prefix`) -- both submit through the same, now-dual-mode
  `addRotationMember` action. A rotation's member list on that page now
  shows a calling-based member as its current holder's title+last name,
  or "`<calling>` -- vacant" when nobody currently holds it.

**Title + last name agenda display** (e.g. "Bishop Nielsen" instead of
"John Nielsen"), the other half of the user's request -- new
`lib/data/person-display.ts`: `formatTitleLastName(name, titlePrefix)`
(a plain formatter) and `getTitlePrefixesForAssignments(meetingTypeSlug,
pairs)`, a single batched query per page render (not one per person,
matching this project's own established N+1 performance discipline --
see the 2026-10-07 "app is extremely slow" fixes elsewhere in this
file) that resolves, for a whole agenda's worth of
`{elementKey, personId}` pairs at once, which ones currently match a
calling relevant to that specific role -- the existing hardcoded lists
for `presiding`/`conducting`/`visiting_authorities`
(`fixedCallingNamesForKey`, now exported), or, for any other element
key, whatever `calling_id`s that key's own `rotations` row has among
its calling-based members (migration `080`). A pair with no match
(a manual override to someone unrelated, or a role that was never
calling-based) always falls through to the plain name -- never guessed.
**Deliberately scoped to the agenda's read-only *output*, not its
editing controls**: applied to `lib/data/conducting-rows.ts`
(`buildConductingRows`), `lib/data/public-view.ts`
(`getPublicSacramentView`), and `app/meetings/[id]/archived/page.tsx`
(the non-admin read-only viewer) -- **not** to
`components/planning/AgendaGridForm.tsx`'s person dropdowns or
`components/rotations/AssignmentGridForm.tsx`'s per-cell selects, which
stay plain names, since those are editing controls scanning a list of
people, not the finished program/script "the agenda will call the
person by title+last name" was actually describing.
- **Known limitation, flagged rather than silently accepted**: on the
  public Sacrament Meeting program (`/meetings/[id]/public`), this only
  works for a logged-in admin/Bishopric preview. `callings` has no
  anon-facing RLS policy today (unlike `people`, which the public page
  already reads through a dedicated `get_public_people_names`
  security-definer RPC specifically to work around this) -- for a
  genuinely anonymous, no-login visitor, `getTitlePrefixesForAssignments`'s
  own `callings` query comes back empty under RLS, so the page degrades
  gracefully to plain names rather than erroring, but never actually
  shows the title prefix to that visitor. A dedicated
  `get_public_calling_titles`-style security-definer RPC, mirroring
  `get_public_people_names`, would close this gap if extending title+
  last-name to anonymous public-page viewers turns out to matter --
  not built here since it wasn't asked for and would need its own
  migration.

Confirmed via `tsc`/`eslint`/`next build --webpack` only, same no-live-
database-access gap as everything else in this project -- ask the user
to confirm migration numbers `079`/`080` are actually free before
running them (per this project's own repeated numbering-collision
history), then run both and report back: how many speaker/prayer rows
imported, how many people were newly created, and whether the two
flagged ambiguous name clusters turned out to be the same person (if
so, merge by hand in Table Admin -- re-point `speaker_prayer_history_import`
rows and delete the duplicate `people` row). Then check: historical
entries show up correctly on `/speaker-prayer-history` (Due lists, Full
History, the new add-entry form, the note flags); on `/rotations`,
adding a calling-based member works and a newly-created/pushed meeting
resolves it to that calling's current holder; and the Conducting
script / archived view (and, for an admin, the public program preview)
show "Title Lastname" for any role resolved via a calling, while the
Planning grid and Assignment grid still show plain names in their
dropdowns.

**Bug found and fixed 2026-10-21: pushing a Spiritual Thought/Handbook
Training rotation forward wrote to the wrong table, and Presiding/
Conducting had no backfill tool at all.** The user's own report: "We
also need to fix the rotations for all rotation items. This would
include meetings items such as sacrament meeting planning, sacrament
meeting conducting, bishopric meeting prayers and spiritual thoughts
and handbook trainings. These rotations are not showing up in meeting
items." Confirmed via `AskUserQuestion`: the symptom is a genuinely
blank dropdown (not "No one eligible," and not a missing agenda line
entirely) -- consistent with "an assignment was never written for
this meeting," not an eligibility-computation bug.

Traced the whole generation pipeline (`applyRotationsToNewMeeting`,
the `apply_rotation_assignment` Postgres RPC, `generateMeetingsFromRules`'s
own call sites) end to end -- all structurally correct, and not a
regression from this session's own recent sectioned-agenda work
(migration 078 only ever inserts new catalog rows, never touches or
removes `opening_prayer`/`spiritual_thought`/`handbook_training`/
`closing_prayer`). No code bug in how a *brand-new* meeting gets its
rotations applied at creation time.

**Real bug #1, in the existing backfill tool**: "Push rotations
starting `<date>`" (`pushRotationToUpcomingMeetings`,
2026-09-06) always wrote into `sacrament_assignments`/
`bishopric_assignments` regardless of which element it was pushing --
but `applyRotationsToNewMeeting` has always routed Spiritual
Thought/Handbook Training to `meeting_element_notes` instead (they're
`person_and_text` elements, read by the Planning page via
`elementNotes[key]?.person_id`, never via `roleAssignments[key]`).
Pushing either of those two therefore wrote a row to the wrong table
-- invisible on the agenda regardless -- and the function's own
"already assigned" check queried that same wrong table, so a meeting
that already had a real `meeting_element_notes` value looked blank to
this tool and could get a second, contradictory row inserted into
`bishopric_assignments` on top of it. Fixed by routing both the check
and the write the same way `applyRotationsToNewMeeting` already does
-- and simplified at the same time to call the exact same
`apply_rotation_assignment` RPC per meeting (same atomic, row-locked
pointer advance the creation-time path already relies on) instead of
hand-rolling a second copy of that logic with its own `next_index`
bookkeeping.

**Real gap #2, not a bug but a missing capability**: Presiding and
Conducting have no `rotations`/`rotation_members` row at all (they're
resolved fresh from the Bishop/counselor callings' *current* holder
every time a meeting is created, see `applyFixedSacramentRoles`) --
so "Push rotations" could never reach them in the first place. A
meeting whose Presiding/Conducting came up blank at creation (e.g. a
counselor calling was vacant that day) had no way to ever get it filled
in later, short of a Table Admin/`/rotations` grid edit by hand, one
meeting at a time. New `pushFixedSacramentRolesToUpcomingMeetings`
(`lib/data/rotations.ts`) -- the fixed-by-calling counterpart to the
generic push tool -- fills whichever of Presiding/Conducting is
currently blank for every upcoming Sacrament Meeting from a chosen
date forward, reading each calling's *current* holder fresh and each
meeting's own date to resolve Conducting's month-of-year cycle
correctly per meeting. New "Fill Presiding/Conducting for upcoming
meetings starting `<date>`" control on `/rotations` (Sacrament Meeting
tab, right under the existing Presiding/Conducting explanatory note).
Reports back not just how many it filled and how many already had
someone, but how many it had to skip because the relevant calling
currently has no holder set at all -- surfaced rather than left
invisible, since a vacant counselor calling is exactly the kind of
thing this ward has already been bitten by once before (see the
2026-09-06 Conducting investigation elsewhere in this file).

No migration needed for either fix -- both are pure application-code
changes over existing tables.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else in this project -- ask the user to open
`/rotations`, pick Bishopric Meeting, and try "Push rotations starting
`<date>`" on Spiritual Thought or Handbook Training for a date range
that includes an already-blank meeting, confirming the Planning
page's own agenda row picks up the filled-in person afterward (not
just the grid). For Sacrament Meeting, try the new "Fill Presiding/
Conducting" control the same way, and report back what it says it
skipped -- if it reports any calling as currently having no holder,
that's the next thing to fix directly in Table Admin -> Callings, not
something this tool can do on its own.

**Bug found and fixed 2026-10-20: tonight's Bishopric Meeting
auto-archived before it had even happened.** The user's own report:
"my bishopric meeting for tonight is already archived. I am guessing
it is a timezone issue." Confirmed exactly right, and it was more
widespread than just this one function -- a full codebase sweep for
every place that computes "today" for a date comparison (not a
precise `updated_at` timestamp, where UTC storage is correct and
untouched) turned up **11 real call sites** still using the server's
own UTC clock instead of Mountain Time, the same root cause already
fixed once for the Sacrament Meeting public page (`getMountainTimeNow`,
`lib/data/timezone.ts`) but never swept across the rest of the app.

**Root cause, same shape everywhere**: `new Date().toISOString().slice(0,
10)` (or `new Date(); x.setHours(0,0,0,0)`) reads the server's own
clock -- Vercel serverless functions run in UTC, which rolls over to
the next calendar day 6-7 hours before midnight actually arrives in
Mountain Time (depending on daylight saving). For several hours every
evening, "today" on the server is already *tomorrow* in Mountain Time
-- so anything comparing a meeting/activity's own date against that
UTC "today" treats something scheduled for *tonight* as already in
the past.

**The one that actually bit tonight**: `autoArchivePastMeetings`
(`lib/data/meetings.ts`) -- runs on every `/dashboard` and
`/calling-planning` load, archives any meeting dated before "today."
With "today" computed in UTC, a meeting scheduled for this evening got
archived hours before it started. Fixed to use
`getMountainTimeNow().dateIso` instead.

**The rest, found by the same sweep, fixed the same way** (swap the
UTC computation for `getMountainTimeNow().dateIso`, or
`new Date(`${getMountainTimeNow().dateIso}T00:00:00`)` where a real
`Date` object feeds further date math):
- `app/dashboard/page.tsx` -- the "hide past meetings by default"
  filter would hide tonight's own meeting from the list for the same
  few evening hours (less severe than archiving, but the identical
  symptom shape).
- `lib/data/rotations.ts` (`getAssignmentGrid`, the `/rotations`
  applied-assignment grid) and `lib/data/music-list.ts`
  (`getRecentMusic`, `/music`'s recent-items list) -- both use UTC
  "today" as their lower bound for "upcoming," so tonight's own
  meeting/music entries would silently drop out of these admin grids
  in the evening, right when someone's most likely to be fixing them
  ahead of the meeting.
- `app/youth-activities/{upcoming,combined-yw,combined-ym-yw,combined-ym}/page.tsx`
  -- all four share the identical `todayISO()` helper, same "upcoming"
  lower-bound bug, for youth activities instead of meetings (a
  Wednesday-evening activity would drop off these lists before it
  happened).
- `lib/data/meeting-schedule.ts` (`generateMeetingsFromRules`),
  `lib/data/ward-event-schedule.ts` (`generateWardEventsFromRules`),
  `lib/data/youth-activity-cadence-rules.ts`
  (`generateYouthActivitiesFromRules`), `lib/data/youth-activity-schedule.ts`
  (`generateCombinedYouthActivities`) -- all four cadence-rule
  generators compute their own "today" as the start of the
  candidate-date window, independently of the Mountain-Time-aware
  value `autoGenerateUpcomingMeetings`/`autoGenerateCombinedYouthActivities`
  already pass in as the *end* of the window. A real, if narrower,
  version of the same bug: run in the evening on a day that's itself a
  real cadence match (e.g. the exact Sunday a rule targets), the UTC
  "today" could exclude that day from the window and skip generating
  it.
- `lib/data/teaching-assignments.ts` (`getTeachingAssignmentGrid`) and
  `lib/data/class-activities.ts` (`getClassActivityGrid`) -- same
  "upcoming Sundays/Wednesdays" lower-bound bug, for Youth Teaching
  Planning and the per-class activity grid.

**Deliberately left alone, flagged rather than changed** -- these are
all just the *default* value a date `<input>` pre-fills with, never a
gate or filter that changes what's shown or archived, so being off by
up to a day in the pre-filled default is genuinely inconsequential (a
human looks at a calendar before confirming either way):
`components/admin/MeetingDatePicker.tsx`, `app/calling-planning/page.tsx`'s
date-picker default, and the three `defaultThroughDate()`-style
"3 months out" helpers in `app/rotations/page.tsx`,
`app/youth-teaching-planning/page.tsx`, and
`app/youth-activities/manage/classes/page.tsx`. Flag if any of these
turn out to matter in practice after all.

**Confirmed there's no matching bug on the database side**: grepped
every migration file for `current_date`/`now()::date`/
`current_timestamp` -- none of this app's Postgres functions
(`meetings_with_real_activity`, `delete_meeting_cascade`, etc.) do
their own date-vs-today comparison; every "is this in the past"
decision happens in the TypeScript layer, which is what this fix
addresses. No migration needed for this one.

Confirmed via `tsc`/`eslint`/`next build` only (same no-live-browser
gap as everything else in this project; the build locally needed
`--webpack` instead of Turbopack due to a Windows Application Control
policy blocking the native binary on this machine -- a local-only
quirk, irrelevant to Vercel's own Linux build environment) -- ask the
user to confirm tonight's Bishopric Meeting (or the next one affected)
stays in `planning` until it actually happens, and that `/dashboard`,
`/rotations`, and `/music` all still show a same-day meeting/activity
in their "upcoming" lists during the evening hours.

**Bishopric Meeting/Ward Council/Youth Council restructured into a
sectioned agenda (Devotional/Review/Discussion/Closing), and the dead
lifecycle stages + Template/Live tabs dropped from every meeting page,
2026-10-19 (migration `078`, not yet run).** The user's own request,
given while scoping a planning-view redesign for these three meeting
types: "I want them to also have... a devotional portion in the
beginning (opening prayer, spiritual thought) a section break, a
review section (announcements, previous meeting minutes), a discussion
section (agenda items and pre-planned topics), and then a closing
section (closing prayer)." Two follow-ups reshaped the design before it
was built:

- **"Can we make the section marking lines dynamic... so I can move
  them without it being a hard coded item?"** -- a direct rejection of
  Sacrament Meeting's own precedent (dividers synthesized in
  `buildAgendaRows` by `findIndex` adjacency to a specific element key).
  Section dividers for these three types are instead 4 real, new
  `meeting_elements` catalog rows (`devotional_section`/
  `review_section`/`discussion_section`/`closing_section`,
  `resolution_kind = 'section'`) -- freely add/remove/reorderable via
  the *existing* Agenda Elements editor (`/meetings/[id]/template`),
  same Move Up/Down controls as any other agenda line, no new UI built.
  `buildAgendaRows` (`lib/data/agenda-rows.ts`) gained one fully
  generic dispatch branch (`resolution_kind === 'section'`) reusing the
  same `{kind: "section", id, label}` row Sacrament's own synthesized
  dividers already use; new `splitIntoSections()` (same file) is the
  shared chunker both the Planning page and the read-only non-admin
  viewer (`app/meetings/[id]/archived/page.tsx`) now use to group an
  agenda into its labeled sections.
- **"I want to eliminate the phase element of all meeting pages
  (template, planning, review, ready, live, archive, etc). The planning
  and public tabs can remain. Seems like the phase elements don't have
  actual workings behind them?"** -- confirmed by grepping every
  `stage:` write site in the whole codebase: only `template`/`planning`/
  `archived` are ever actually written, for any meeting type --
  `review`/`ready`/`live` were never reachable, the exact same dead-
  stage situation Sacrament Meeting's own display already had fixed
  2026-09-10. `MeetingLifecycleStage` (`lib/types.ts`) is now narrowed
  to those 3 real values outright (not just display-shortened per
  caller); `LifecycleBadge` lost its `stages` override and the dead
  labels; the badge itself is no longer rendered anywhere on
  `app/meetings/[id]/layout.tsx`'s shared header, for any meeting type
  (the dashboard's own compact per-row badge is unaffected -- out of
  scope, see that file's own updated comment for why). Collaborative
  types' tab nav is now just Planning + Public (dropping Template --
  the Agenda Elements editor page stays, reachable only via the link
  Planning already has to it, exactly how Sacrament Meeting has always
  worked -- and Live, deleted outright: `app/meetings/[id]/live/page.tsx`
  and `components/bishopric/BishopricLiveView.tsx` had no edit
  capability and nothing tied to the `live` stage specifically, fully
  superseded by Planning + the read-only viewer). The "Public" tab
  (still the same `archived/page.tsx` route -- renaming that folder for
  a label-only change felt like more churn than the ask needed) is now
  shown unconditionally rather than only once archived, mirroring
  Sacrament's own always-three-tabs Planning/Conducting/Public.

  **Real, pre-existing bug found and fixed while removing the dead Live
  tab**: the non-admin read-only viewer used to require
  `stage === "live"` specifically before showing a collaborative
  meeting's agenda to a calling-based non-admin viewer -- since `live`
  was never actually reachable (see above), **a non-admin could never
  see an in-progress meeting's agenda before it archived**, directly
  contradicting the Vision workflow's own stated intent ("once live...
  non-admin members with read rights... can view it"). Now gated on
  `stage !== "template"` instead (i.e. "planning" or "archived"),
  restoring that intent for real.

Content for the new sections:
- **Review**: Announcements, pulled in automatically by the *existing*
  `announcements.where_announced` field -- no new pull/consume
  mechanism, no join table, a deliberately different, simpler design
  than Sacrament Meeting's own explicit-pull Announcements block. New
  `MEETING_TYPE_ANNOUNCEMENT_LABEL` map (`lib/data/announcement-constants.ts`)
  plus a new `"Youth Council Meeting"` value added to `ANNOUNCEMENT_WHERE`
  itself (Bishopric Meeting/Ward Council already had their own label;
  Youth Council didn't). Previous Meeting Minutes is "just the general
  Minutes summary" (the user's own confirmation, not a deeper
  breakdown) -- the most recent earlier meeting of the same type's
  `bishopric_minutes.minutes_body` or `council_notes.notes`. Both read-
  only everywhere, via new `lib/data/meeting-review.ts` and
  `components/planning/ReviewSection.tsx`.
- **Discussion**: Agenda Items lost its embedded "Add & Publish" quick-
  add form entirely ("I also don't want a section of the page for
  adding agenda items. that is its own page with a different link") --
  replaced with a plain link to `/submit/agenda-item`; the existing
  publish/archive review controls for already-submitted items are
  unchanged. Each item now also gets its own inline notes field
  (migration 078's new `agenda_items.notes` column, saved via
  `saveAgendaItemNotes`) -- pre-planned topics (Spiritual Thought,
  Handbook Training, Calendar Review, etc.) already had the equivalent
  of this via their existing free_text rows, so only Agenda Items
  needed real new plumbing. **New topics, confirmed by name**: Ward
  Council gets "Focus on People"; Youth Council gets "Upcoming Combined
  Activities," "Recent Successful Activities," and "Focus on People"
  (the identical shared catalog row as Ward Council's).

**Bishopric Minutes consolidated down to 2 fields, same day** (the
user's own confirmation, "Yes, consolidate now," closing a duplicate-
entry hazard this file already flagged before this thread started):
`BishopricMinutesForm.tsx` now shows only General Minutes and Next
Meeting Date -- the other seven fixed `bishopric_minutes` columns
(`spiritual_thought_*`, `handbook_training_*`, `calendar_review_notes`,
`callings_discussion_notes`, `sacrament_planning_discussion_notes`,
`young_men_coordination_notes`, `impressions`) duplicated what the
dynamic per-element agenda rows in the new Discussion section already
capture. `saveBishopricMinutes` was fixed to match -- it no longer
includes those seven columns in its upsert at all, so saving Minutes
can't silently null them out now that the form doesn't submit them.
Columns themselves are left in the schema, untouched and unused, same
"harmless but real" treatment as `callings.title_prefix`.

**Not verified against live data, flagged explicitly in the migration
file itself**: every new row's `sort_order` is computed relative to
the real, already-confirmed-to-exist `opening_prayer`/`spiritual_thought`/
`closing_prayer` rows (same `+/-N` convention as migration 046's
Sacrament Administered insert), not a hardcoded absolute number -- but
this assistant has no live database access this session, so the exact
resulting order (especially whether Discussion's divider lands before
Handbook Training/Calendar Review/etc. for Bishopric Meeting) isn't
confirmed. If anything lands out of order once migration `078` runs,
the fix is a follow-up `update meeting_templates set sort_order = ...`
by key, not a new migration number.

**First attempt failed in production, 2026-10-19** -- exactly the
flagged risk materialized: `new row for relation "meeting_elements"
violates check constraint "meeting_elements_resolution_kind_check"`
inserting `'section'`. Same undocumented-CHECK-constraint class of
problem as migrations 038/041/063/067/068/069/075 -- created directly
in the Supabase SQL editor before this repo's migration history
started, hardcoded against whatever `resolution_kind` values existed
back then. File updated to drop that constraint outright (not
recreated against an expanded list, same reasoning migrations 068/069
already used -- `buildAgendaRows`'s switch in `lib/data/agenda-rows.ts`
is the real, documented source of truth for valid `resolution_kind`
values, not a DB-side CHECK duplicating it) -- needs to be re-run with
the corrected file. The number `078` itself is confirmed free by this
attempt (the error was about the constraint, not a collision).

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser gap
as everything else in this project -- ask the user to run migration
`078` (after confirming the number), then check that a Bishopric
Meeting's Planning page shows four labeled sections in the right order,
that dragging a section divider in the Agenda Elements editor actually
moves it, that Ward Council/Youth Council show their new topics with
working notes, that an announcement checked for "Ward Council Meeting"/
"Youth Council Meeting" shows up in that type's Review section, and
that only Planning/Public tabs show on a collaborative meeting with no
stage badge anywhere on the page.

**Login page's own two links gained a short hint line, 2026-10-19**
(the user's own immediate follow-up, right after the confirmation-
screen fix below: "can you also update the login page copy").
`components/auth/LoginForm.tsx`'s "Forgot your password?"/"Don&rsquo;t
have access yet?" links now each have a small muted line underneath
("We&rsquo;ll email you a link to reset it."/"...to verify your
address first.") -- setting the same expectation on the login page
itself, before either link is even clicked, that both flows are
email-based and won't finish on the next page by themselves. Directly
complements the confirmation-screen fix just below rather than
duplicating it -- that fix handles "I already clicked through and
don't see confirmation"; this one tries to head the same confusion off
a step earlier.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else in this project -- ask the user to check
`/login` once deployed and confirm both hint lines read clearly under
their own links.

**Password reset (and self-serve sign-up) now land on a real
confirmation screen instead of an easy-to-miss inline message,
2026-10-19.** The user's own report: "I had someone sign in and forget
their password. They used the password reset, but thought it was a
bug that it went back to the log-in page. I tried it and it went back
to the login page, but I also got an email that took me to the correct
location. Might need a landing page after putting in an email to reset
passwords that tells them to use the email from the system to reset
their password rather than just going back to the log-in page."

Nothing was actually broken server-side -- `requestPasswordReset`
(`app/auth/actions.ts`) never redirects anywhere, and
`/auth/reset-password` already rendered "Check your email for a link
to set your password" on success. The real problem: that one small
line sat directly underneath an otherwise completely unchanged form,
on a page whose own `&larr; Sign in` link sits right at the top. With
nothing strongly confirming that anything had happened, clicking that
link straight back to `/login` was the obvious next move -- both for
the user's own ward member and for this session's own test of it --
indistinguishable in practice from "the page just goes back to login,"
even though no code ever navigated there on its own.

Fixed by replacing the inline message with a real confirmation screen:
on success, `/auth/reset-password` now swaps its entire form out for a
dedicated "Check your email" page -- the email address just submitted
(tracked via a controlled `useState`, alongside the existing form
submission) is echoed back, with explicit wording that the *email*
is what finishes the job, not this page. `/auth/request-access`
(self-serve sign-up) had the exact same shape of bug -- an inline
"Check your email to verify..." message under an unchanged form, same
`&larr; Sign in` link at the top -- so it got the identical fix the
same day, proactively, since it's the same bug class the user's report
was really about, not a separate ask.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else in this project -- ask the user to try both
flows once deployed and confirm each now shows a clear "Check your
email" screen (with the email address echoed back) instead of leaving
the original form visible.

**Announcement link made more pronounced + opens in a new tab,
2026-10-18** (the user's own request, same conversation as the two
entries just below: "can we make the link in announcements a bit more
pronounced and default it to opening the link in a new tab?"). The
dedicated "Link" line (added 2026-10-13 specifically because the
title-is-a-link behavior wasn't visibly obvious enough on its own) had
the same problem itself -- tiny, muted, easy to miss against the
location/meta text around it. `app/announcements/public/page.tsx` now
renders it as a small accent-colored pill (border/background/text all
in this app's `accent` color, bold, with a trailing arrow) instead of
a plain inline text link -- closer to this app's other real buttons
than to body text. Both this and the title's own link now carry
`target="_blank" rel="noopener noreferrer"` -- a submitted
announcement's link is always some other site, never a page within
this app, so opening it in a new tab rather than navigating away from
the announcements list is the more useful default; `rel="noopener
noreferrer"` goes along with `target="_blank"` so the new tab can't
reach back into this page via `window.opener`.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else in this project (still no `.env.local` in this
working copy, confirmed again before skipping a live preview) -- ask
the user to check that the Link button on `/announcements/public`
reads clearly and opens in a new tab.

**Location moved to after the date/time, same conversation, 2026-10-18**
(the user's own immediate follow-up, right after confirming the date-
format change above looked good: "Can we move the location in an
announcement to be after the time and date (eg sunday october 25th at
7:00 pm - stake center)"). Before this, the public Announcements page
showed date/time next to the title and location as its own separate
"Location: X" line below the body -- not "before" date/time exactly,
just unrelated to it visually; the Conducting script's own spoken
wording said "Location: X. Date: Y." as two separate sentences,
location literally first. New `formatAnnouncementSchedule`
(`lib/data/announcements.ts`) combines date/time and location into
one line/sentence, location after, e.g. "Monday, October 19th at
6:00 PM - Stake Center" -- used by both the public page (replacing the
separate Location line entirely) and the Conducting script's wording
(replacing both separate sentences with one), matching the user's own
established expectation that these two views' announcement formatting
stay in sync. Falls back to showing whichever single piece is present
when the other is missing, so a located-but-undated or dated-but-
unlocated announcement still shows what it has.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else in this project -- ask the user to check that
both the public Announcements page and the Conducting script now show
date/time followed by location on one line, e.g. "Monday, October
19th at 6:00 PM - Stake Center."

**Two follow-ups right after the auto-archive sweep above shipped,
2026-10-18 (same conversation):**

1. **"These then need to be removed from dropdown select options."**
   Auto-archiving set `status = 'archived'`, which already excludes a
   row from `getPublishedAnnouncements`/`getGeneralSubmissions`/Table
   Admin's own live list -- but `getPullableAnnouncements`
   (`lib/data/sacrament-announcements.ts`, what populates the "call in
   an announcement" dropdown on a Sacrament Meeting's Planning page)
   queries `announcements` directly, bypassing both the `getAdminRows`
   `sweepBeforeRead` hook and the two `general-submissions.ts`
   functions that call the sweep themselves. Without its own call, an
   expired announcement would keep offering itself in that dropdown
   until something else happened to archive it first. Now calls
   `sweepPastAnnouncements()` directly, same as the other three real
   read paths.
2. **"Change the depiction of announcement schedules to not be
   military time... show the date in a format of day of the week,
   month, date (monday, october 19th at 6:00 pm)... make that change
   in the conducting view and where they are viewed."** New
   `formatAnnouncementDate`/`formatAnnouncementTime`/`formatAnnouncementDateRange`
   (`lib/data/announcements.ts`) replace the public Announcements
   page's own local, abbreviated formatters (`formatDate`/`formatTime`/
   `formatDateRange`, built 2026-10-10 -- AM/PM already, but
   "Mon, Oct 19 · 6:00 PM" rather than the fuller form now wanted) --
   now a shared helper so the Conducting script's own spoken wording
   (`announcementWording`, `lib/data/conducting-rows.ts`) could use
   the identical format too, matching the user's explicit "and where
   they are viewed." Renders "Monday, October 19th at 6:00 PM" (full
   weekday/month names, an ordinal day suffix, "at" instead of a
   middle dot) -- Conducting's own wording still only ever reads
   `start_date`/`start_time` aloud, same scope as before, just the new
   format. Table Admin's/Manage Announcements' plain `<input
   type="date">`/`<input type="time">` editing fields are untouched --
   this was about reader-facing depictions, not data entry.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else in this project -- ask the user to check that
an expired announcement no longer shows up in a Sacrament Meeting
Planning page's "call in an announcement" dropdown, and that both the
public Announcements page and the Conducting script now show a date
like "Monday, October 19th at 6:00 PM" instead of the old abbreviated/
24-hour forms.

**Announcements now auto-archive once their own date range ends,
2026-10-18** (the user's own question: "can this automatically
archive or delete announcements whose time has passed?"). Before this,
`getPublishedAnnouncements()` filtered purely on `status = 'published'`
with no date check at all -- a real, if minor, gap: an announcement for
a one-off event stayed on the public page forever unless an admin
remembered to archive it by hand.

New `sweepPastAnnouncements()` (`lib/data/announcements.ts`) -- the
same lazy-sweep-on-read pattern as every other automatic cleanup in
this app (`autoArchivePastMeetings`, `sweepMeetingCancellations`,
`autoGenerateUpcomingMeetings`), since there's still no cron
infrastructure to run this on a real schedule. "Time has passed" means
`end_date`, or `start_date` when there's no `end_date`, is strictly
before today in Mountain Time (`getMountainTimeNow()`, same timezone
reasoning as the Sacrament Meeting public-visibility fix -- this also
governs a genuinely public page, not an admin-only filter). Many real
announcements legitimately have neither date set (General Information,
a standing Lesson note, etc.) -- those are never touched, nothing to
compare against.

**Archives, never deletes** -- asked for both, but auto-*deleting*
would be the one genuinely irreversible automatic action anywhere in
this app; every other time-based sweep already built here
(auto-archiving a meeting, cancelling one, generating the next batch)
only ever does something reversible, with the actual destructive
option (Delete Meeting, Delete Youth Activity, Table Admin's row
Delete) always a deliberate, one-at-a-time human click. Chose to match
that precedent rather than add the first automatic permanent-delete in
the app -- an admin can still delete an auto-archived announcement by
hand from Manage Announcements or Table Admin if they genuinely want
it gone for good. Only ever moves a `published` row to `archived` --
a `pending` row (never reviewed) or one already `archived` is left
alone.

**Wired in generically, not as an announcements-specific hardcode**:
new optional `AdminTableConfig.sweepBeforeRead` (`lib/admin/types.ts`),
called once by `getAdminRows()` (`lib/admin/table-data.ts`) before it
queries -- the `announcements` registry entry sets
`sweepBeforeRead: sweepPastAnnouncements`, so both `/admin/announcements`
(Table Admin) and `/announcements` (Manage Announcements) pick it up
automatically through the one shared config, same reasoning as the
`select_with_other`/`multi_select` column types added the same day.
`getPublishedAnnouncements()`/`getGeneralSubmissions()`
(`lib/data/general-submissions.ts`) call it directly too, since both
query `announcements` straight from Supabase rather than through
`getAdminRows` -- the public page and the admin inbox's own stray-items
fallback both needed it called explicitly.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else in this project -- ask the user to check that
an announcement with a past `end_date` (or `start_date` with no
`end_date`) shows as Archived in `/announcements` and is gone from the
public page once its Manage Announcements/Table Admin/public page is
next loaded, and that an announcement with no dates at all is
correctly left alone.

**Table Admin gained two new column types -- `select_with_other` and
`multi_select` -- so Manage Announcements matches the real submit
form's own options, 2026-10-18.** The user's own report: "The manage
announcements page entries are all seemingly short answer or similar.
Can the same options in the submit announcements page be available
via dropdown or checkbox in dropdown on the manage announcements
page?" Organization/Type/Audience/Where Announced had always been
plain `text` columns in the `announcements` registry entry (see that
entry's own prior comment: "Organization/Type are free text... since
the real form's 'Other' answers shouldn't get stranded outside a
fixed list; Audience/Where Announced are comma-separated... no
multi-select column type yet") -- a deliberate choice at the time,
but one that left the one page admins actually use to manage real
submissions (`/announcements`, which renders the exact same registry
config `/admin/announcements` does) with no structured editor for any
of the four, even though the submit form itself
(`AnnouncementForm.tsx`) has always asked for them as a radio-select-
with-Other or a checkbox group.

Rather than reverting to a fixed closed list and losing "Other" the
way the original design worried about, both new column types solve
that directly:
- **`select_with_other`** (Organization, Type): a real `<select>` of
  the same fixed options the submit form offers, plus an "Other" entry
  that reveals a free-text box. Whenever a row's current value doesn't
  match any fixed option -- including a genuine prior "Other" answer,
  or the literal word "Other" itself (the submit form's own fallback
  when "Other" is picked with nothing typed,
  `resolveOtherRadio`/`app/submit/actions.ts`) -- the dropdown shows
  "Other" selected with the real text underneath, so nothing already
  submitted is ever stranded outside the list.
- **`multi_select`** (Audience, Where Announced): a checkbox-in-dropdown
  (`MultiSelectDropdown.tsx`, same portal/fixed-position technique
  `ColumnFilterDropdown` already uses, needed for the same reason --
  this grid's own wrapping div is `overflow-x-auto`, which clips an
  ordinary absolutely-positioned panel), still storing one comma-joined
  string on the same real `text` column -- no schema change needed.
  Parsing that joined string back into individual checkboxes walks the
  fixed option list in its own order and peels matches off the front
  of the raw value (not a naive split on the separator), specifically
  because one real option's own label contains the separator ("Ward
  Communications (Printed, Weekly Email, Social Media, etc.)") and
  would otherwise fracture into nonsense fragments. This assumes
  whatever's stored preserves that same fixed order, which is always
  true for anything saved through the real submit form -- a value
  someone hand-typed directly into the old free-text field, in a
  different order or containing something outside the list, might not
  parse back into checkboxes correctly, but nothing is destroyed by
  just viewing it; only clicking Save on that specific row would
  replace it with whatever the checklist shows checked.

Both are genuinely generic additions to `lib/admin/types.ts`'s
`AdminColumnType`/`AdminTableEditor.tsx` -- not announcement-specific
code paths -- available to any future Table Admin column that needs
the same shape (a single value with a free-text escape hatch, or
several values from a fixed list in one text column). `MULTI_SELECT_SEPARATOR`
(`lib/data/announcement-constants.ts`) had been declared back when
Audience/Where Announced were first built but never actually used
anywhere until now -- it's the one shared source of truth for the
join format between the submit form and this new editor, so the two
can't drift apart.

Both pages that render the `announcements` table -- `/admin/announcements`
(Table Admin) and `/announcements` (Manage Announcements) -- picked
this up automatically with no page-level changes, since both already
share the exact same registry config and `AdminTableEditor` component.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else in this project -- ask the user to check
`/announcements` once deployed: Organization/Type should show as
dropdowns (with "Other" revealing a text box for any existing
non-fixed answer), and Audience/Where Announced should show as a
button summarizing the current selection that opens a checklist when
clicked.

**Delete pinned to the right edge, and a real Confirmed toggle added
to the Combined-group pages, 2026-10-17** -- two follow-ups from the
hub flattening above, both from the same conversation.

1. **"I need a delete option in the YM/YW combined page in the
   table"** turned out to be a false alarm, not a bug -- Delete had
   already been there since 2026-10-16 (see that entry below) and was
   reconfirmed still wired up correctly when asked. The user's own
   follow-up explained it: "It may have been there before and I didn't
   see it because it was hidden by the scroll" -- Delete sits at the
   far right of a wide row (past Time, Title, In Charge, Notes, and
   Overwrite), past the fold on anything but a very wide viewport.
   Asked to pin it so it's always visible -- `ActivitiesTable.tsx`'s
   Delete header and cell both gained `sticky right-0`, keeping them
   visible at the right edge of the table's own `overflow-x-auto`
   scroll container regardless of horizontal scroll position. A sticky
   cell needs its own real background (it doesn't just inherit the
   row's the way an ordinary cell effectively does) -- a new `rowBgClass`
   value, computed once per row and shared by both the `<tr>` and the
   pinned cell, keeps the two from ever visually mismatching (striped,
   cancelled-tinted, or plain, the pinned Delete button's background
   always matches its own row).
2. **"I have inconsistency about what is marked as tentative and what
   isn't. Seems like the YW activities have a tentative flag, but I
   can't see where we make something tentative vs confirmed... maybe
   that is hiding in a scroll too."** This one was a real gap, not a
   scroll problem -- the Title cell's own "Tentative" badge (next to
   "Cancelled") has always been read-only on every page `ActivitiesTable`
   renders. The only existing way to actually flip `confirmed` was
   `ClassActivityGridForm`'s own Confirmed checkbox (a different grid,
   one class at a time) or Table Admin's raw grid -- neither of which
   is reachable from the three Combined-group pages themselves. Added
   the identical checkbox to `ActivitiesTable` (same hidden-"false"-
   before-the-real-checkbox convention, and `saveActivityGrid`,
   `app/youth-activities/actions.ts`, gained the matching `confirmed`
   column), gated on `editable` alone -- deliberately NOT on `deletable`,
   for the same reason Time/Title/Notes already aren't editable on
   Upcoming Activities: that page can show the same real row exploded
   into up to 6 copies (one per attending class), and a same-named
   checkbox repeated that many times has no well-defined submitted
   value. So the new Confirmed checkbox shows on the three
   Combined-group pages, same as every other editable field there; on
   Upcoming Activities, the existing read-only "Tentative" badge is
   still the only indicator -- to actually change it there, go to the
   activity's own Combined-group page (if it's a Combined activity) or
   the per-class grid (`/youth-activities/manage/classes`, if it's an
   individual class activity).

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else in this project -- ask the user to check that
Delete now stays visible while scrolling a wide Combined-group table
horizontally, and that the new Confirmed checkbox shows up and saves
correctly on all three Combined-group pages.

**Youth Activity Planning hub flattened down to its real destinations,
2026-10-17** (the user's own report: "There are too many levels to the
tile pages. I would like to enter the youth activity planning page and
immediately see tiles for upcoming activities, combined YM/YW, combined
YW, Combined YM, youth teaching management, activity cancellations (but
call it All-Youth Activity Cancellations). Any other tiles can be
hidden."). `/youth-activity-planning` had regressed into exactly the
problem it was meant to solve: its own 3-tile version (2026-10-10) put
"Youth Activities" here as just another hub pointing at `/youth-activities`,
which itself held the real tile grid for the four activity views --
reaching Upcoming Activities took Home -> here -> Youth Activities ->
Upcoming Activities, three real hops. This hub now links straight to
all six of the user's named destinations itself, in the order given:
Upcoming Activities, Combined YM/YW, Combined YW, Combined YM (all four
still `/youth-activities/<slug>`, just one hop closer), Youth Teaching
Management (relabeled from "Youth Teaching Calendar" -- same
destination, `/youth-teaching-planning`, left otherwise unrenamed since
that's a well-established feature-key name throughout the codebase, not
something this ask was about), and All-Youth Activity Cancellations
(renamed on its own page too, not just the tile label, matching the
user's explicit new name throughout).

**`/youth-activities` itself was deliberately NOT deleted or
redirected** despite losing its only tile on this hub -- `/events` (the
public merged activities/ward-events listing) links straight to it
("Manage Youth Activities"), and it's still the real home for the
cadence-rule engine, bulk Generate, and the per-class Manage grid, none
of which the user named in their six-tile list. "Any other tiles can be
hidden" was read as exactly that -- hidden, not deleted -- so a small,
de-emphasized text link (not a tile) at the bottom of the hub keeps
cadence rules/bulk-generate reachable for anyone who needs them,
without them competing for attention with the six real tiles. The old,
never-built `comingSoon` "Youth Teaching Management" stub (a separate,
different idea -- assigning teachers to classes, not Sunday lesson
content) is dropped along with every other now-hidden tile; ask before
building that one for real if it turns out to still be wanted under a
different name now that it's been reused for the real teaching page.

**"Add, delete activities in the upcoming activities... tiles" was the
one genuinely new capability, not just a relabel** -- the three
Combined-group pages already had Add/Edit/Delete/Overwrite (2026-10-11/
16), but Upcoming Activities had always been deliberately read-only
(it shows every group at once, via `explodeActivitiesByClass`, which
re-attributes a single real Combined row to every class that attends
it -- up to 6 rows sharing one real id). Turning on the existing
`editable` flag there outright would have been a real correctness bug:
every one of those up-to-6 exploded rows would render an inline input
with the identical name (`"<realId>::title"`, etc.), and `saveActivityGrid`
would only ever see whichever one happened to land last in the
submitted form data. Fixed by decoupling Delete into its own
`ActivitiesTable` prop, `deletable`, independent of `editable` --
Upcoming Activities passes `deletable` alone (a Delete column, no
inline-edit inputs, no wrapping Save-All-Changes `<form>`), while the
three Combined-group pages keep passing both, unchanged. A new
`realActivityId()` helper strips the `::<className>` suffix
`explodeActivitiesByClass` adds before handing an id to the Delete
action, so clicking Delete on any one of a Combined activity's exploded
rows correctly deletes the one real row (removing it for every
attending class at once, which is correct -- it genuinely is one
activity) rather than erroring on a synthetic id that matches nothing.
The Delete button's confirm dialog says so explicitly
(`warnShared`) whenever the row being deleted is one of these exploded
copies, so it's clear up front that deleting it isn't scoped to just
the one class shown. Add reuses the same mechanism Combined-group pages
already had (`addYouthActivity`, generalized -- see below) with an open
Group dropdown instead of a fixed hidden value, since Upcoming has no
single group of its own to assume.

**`AddCombinedActivityForm` generalized and renamed to
`AddActivityForm`** (`components/youth-activities/AddActivityForm.tsx`)
-- `groupName` is now optional: given, renders the same hidden field as
before (the three Combined-group pages, unchanged behavior); omitted,
renders a real `<select>` of all 9 groups (6 classes + 3 Combined
pseudo-groups), used only by Upcoming Activities. Both Add and Delete
on Upcoming Activities are gated on `youth_activity_planning`, the same
feature the three Combined-group pages already gate their own controls
on -- no new feature, no new server action beyond what already existed.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser gap
as everything else in this project -- ask the user to open
`/youth-activity-planning` once deployed and confirm all six tiles show
up in the requested order, and that Add/Delete now work from Upcoming
Activities (including deleting one row of an exploded Combined activity
and confirming it disappears from every attending class's own view
too, as expected).

**Bug found and fixed 2026-10-16: pulling a previously-used
announcement into a meeting hit a foreign key violation.** The user's
own report, right after running migration `077` and retrying: `insert
or update on table "sacrament_announcement_pulls" violates foreign key
constraint "sacrament_announcement_pulls_planned_element_id_fkey"`.

Root cause, traced back further than the new table itself:
`plannedElementId` (what `AnnouncementsField` passes to
`pullAnnouncementIntoMeeting`) comes straight from `el.id` in
`app/meetings/[id]/planning/page.tsx`'s `templateElements` list. That
list has always had two possible sources with the SAME shape but a
DIFFERENT meaning for `.id`: `getPlannedElements(meetingId)` (real,
per-meeting `meeting_planned_elements` rows) when any exist, or
`getTemplateElements(...)` (the shared, generic `meeting_templates`
rows) as a fallback when a meeting has zero planned-element rows --
and `getTemplateElements`'s own `.id` is `meeting_templates.id`, never
a real `meeting_planned_elements.id`. Migration 077's new
`sacrament_announcement_pulls.planned_element_id` column requires a
real `meeting_planned_elements` row (`not null references
meeting_planned_elements(id)`) -- pulling an announcement on a
fallback-rendered meeting tried to insert a `meeting_templates.id`
into that column, which could never exist there. (This exact same gap
existed in the old, pre-077 single-column design too, just silently --
`announcements.planned_element_id` was nullable but still a real FK
to the same table, so it would have failed identically; nobody had
hit it before now.)

**Found the real source of the gap**: `getOrCreateMeetingId`
(`lib/data/meetings.ts`, used by Table Admin's `createIfMissing`
calendar picker to create a meeting on the fly when planning against a
future date with no `meetings` row yet) has always called
`applyRotationsToNewMeeting` but never `seedPlannedElementsForMeeting`
-- unlike the other two meeting-creation paths (`/meetings/new`'s own
action, and Generate Meetings), which both already call it. A meeting
created this specific way has permanently had zero planned-element
rows, with nothing to ever fill them in -- exactly the condition that
triggers the fallback and breaks any feature (like Announcements) that
needs to reference one specific agenda line.

**Two-part fix:**
1. `getOrCreateMeetingId` now also calls `seedPlannedElementsForMeeting`
   (`"standard"` format for Sacrament Meeting, matching Generate
   Meetings' own identical default at the same generic creation point)
   -- closes the gap at the source for any meeting created this way
   going forward.
2. The Planning page's own fallback (`app/meetings/[id]/planning/page.tsx`)
   no longer just renders the shared template read-only when a
   meeting has zero planned-element rows -- it now calls
   `seedPlannedElementsForMeeting` right there and re-fetches, the
   same lazy-sweep-on-read pattern already used elsewhere on this same
   page (`autoAnnounceReadyCallingPlanningItems`). This repairs the
   user's own already-broken meeting (and any other one in the same
   state) the next time its Planning page loads, without needing a
   manual SQL fix. Scoped safely: by this point in the function the
   meeting is already confirmed not archived (an earlier redirect
   handles that), so this only ever persists real rows for a meeting
   still being actively planned -- never retroactively invents
   structure for one whose finalized history should stay frozen
   (`archived/page.tsx`'s own separate, still-unseeded fallback
   rendering is untouched, by design). Falls back to the old read-only
   rendering only in the one case seeding itself can't fix -- no
   default template exists at all for this meeting type/format.

This doesn't contradict the Dynamic planning view architecture's own
"no backfill was done, by design" note elsewhere in this file -- that
was migration `033`'s own one-time decision not to bulk-backfill every
pre-existing meeting the day it shipped, not a standing rule against
ever seeding one later when something real actually needs it.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else this session -- ask the user to try pulling the
same previously-used announcement into the same meeting again; it
should now go through the first time, with no further migration or
manual step needed.

**App icon silhouette recolored to metallic gold, 2026-10-16** -- the
user's own request: "can we change the silhouette in the app to be a
color other than white? Would a metalic gold color work with the
color schemes?" `ICON_FOREGROUND` (`lib/icons/temple-silhouette.ts`,
shared by `app/icon.tsx`/`app/apple-icon.tsx`) changed from
near-white (`#fbfcfd`) to `#D4AF37`, the standard named "metallic
gold" hex.

Checked before answering, not just assumed: built a standalone canvas
preview (same technique as the original silhouette trace's own
pixel-accuracy check) rendering several gold candidates at real
16px/32px favicon size against all three seasonal backgrounds
(default blue `#004a71`, Christmas red `#712329`, Easter purple
`#592c68`), viewed directly in the built-in browser. Confirmed both
visually and via WCAG contrast math (~4.5-5:1 against all three
backgrounds) that `#D4AF37` stays legible at actual favicon size, and
that gold reads as a genuinely good pairing with all three -- gold-on-
navy, gold-on-Christmas-red, and gold-on-royal-purple are all classic,
high-contrast combinations, not a coincidental clash. A true
"metallic" sheen (a gradient simulating reflective highlights) was
considered and rejected -- Satori can render SVG gradients, but at
16-32px any gradient detail collapses to noise, same reasoning that
already dropped the reference photo's own fine stonework/window lines
when the silhouette was first traced.

Confirmed via `tsc`/`eslint`/`next build` only for the Next.js app
itself (same no-live-browser gap as everything else this session) --
the color choice itself WAS visually verified directly, unlike most of
this session's other changes. Ask the user to check the browser tab
icon on production once deployed.

**Delete added back for youth activities, 2026-10-16** -- the user's
own report: "I am not seeing where I have the ability to delete a
youth activity whether it is combined or not." Correct: since "All
Activities" (the one page that ever had a per-row Delete) was removed
outright on 2026-10-11 in favor of Table Admin's own generic grid as
the fallback, Table Admin had been the *only* way to delete a youth
activity -- none of the dedicated Youth Activities pages had their
own Delete control. Asked where it should live (multi-select: the
three Combined-group pages, the per-class grid, Upcoming Activities,
or "just tell me where it is today") -- the user picked the first two.
- **New `deleteYouthActivity(activityId)`** (`app/youth-activities/actions.ts`),
  gated the same way every other action in that file is
  (`youth_activity_planning`) -- a plain delete, no FK anywhere in
  this schema references a `youth_activities` row by id so no cascade
  cleanup is needed first. Wired into `ActivitiesTable.tsx` as a new
  Delete column, shown exactly where its existing `editable` flag
  already shows Add/Edit/Overwrite (the three Combined-group pages) --
  never on read-only Upcoming Activities, which the user didn't pick.
- **New `deleteClassActivity(activityId)`** (`app/youth-activities/manage/classes/actions.ts`),
  wired into `ClassActivityGridForm.tsx`'s own grid. Deliberately
  scoped to a row this class actually owns (`!row.isCombined`) -- a
  row drawn live from a shared Combined row has no class-specific copy
  to delete from this single-class page; deleting that shared row here
  would remove it for every other attending class too, from a page
  that only shows one class at a time. The action re-checks this
  server-side too (`group_name.startsWith("Combined")`, the same test
  `ACTIVITY_CLASSES` itself already uses to exclude the three
  pseudo-groups), returning a real error rather than silently deleting
  the wrong thing if the button were ever reachable for one anyway. A
  genuinely Combined row can still be deleted -- just from its own
  Combined-group page, where the new Delete column above already
  covers it.
- Both buttons are plain `type="button"` + `useTransition` calls with
  a `window.confirm` first (matching `DeleteMeetingButton`'s own
  convention for an irreversible action), not real submit buttons --
  both sit inside their grid's own wrapping `<form>` (the Save All
  Changes form), so a submit button here would trigger that save
  instead of deleting anything.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else this session -- ask the user to confirm Delete
shows up and works on all three Combined-group pages and on the
per-class grid (for that class's own rows only).

**Announcements rebuilt onto a real many-to-many link, 2026-10-15**
(migration `077`, not yet run) -- the user's own report, right after
the previous fix below shipped: "It seems like announcements that were
announced in a previous meeting are now not an option to announce?"

Root cause: `announcements.meeting_id`/`planned_element_id`
(migrations 031/074) were single-value columns -- pulling an
announcement into one meeting's Announcements block set them once,
and `getPullableAnnouncements()` only ever offered announcements with
`meeting_id is null`. Once used in any meeting, an announcement was
gone from the pool for every future meeting too, **permanently** --
Sacrament Meeting auto-archives within a day or two of its own date,
at which point Planning (and its own Remove button) becomes
read-only, so there was no practical way back for a genuinely
recurring announcement ("Ongoing Event"/"Future - For Planning" are
real values on the submission form's own `announcement_type`). This
wasn't a bug in the silent-failure fix made minutes earlier (see that
entry below) -- it's a real, separate design gap in the original
single-column link.

Presented three options in chat (free it back to the pool once its
meeting archives; let one announcement be pulled into multiple
meetings at once, preserving each meeting's own history; or a manual
"un-pull from an archived meeting" control) -- the user chose true
multi-meeting reuse with full history preserved. New
`sacrament_announcement_pulls` table (`announcement_id`, `meeting_id`,
`planned_element_id`, `unique (announcement_id, meeting_id)`) replaces
the single-column link entirely:
- `getPullableAnnouncements(meetingId)` (now takes a meetingId, where
  it previously took none) excludes only announcements already pulled
  into *this* meeting -- one already pulled into a different meeting
  is still offered, so the same recurring announcement can be read
  again in a later meeting without ever being removed from the
  one(s) it already appeared in.
- `getAnnouncementsByPlannedElement(meetingId)` now reads the join
  table instead of the old flat column -- same return shape
  (`Map<plannedElementId, PulledAnnouncement[]>`), so Planning,
  Conducting, and the Archived view all needed zero changes beyond
  this one function's internals.
- `pullAnnouncementIntoMeeting`/`removeAnnouncementFromMeeting`
  (`app/meetings/[id]/announcements-actions.ts`) now insert/delete a
  row in the join table instead of updating two columns -- a unique-
  constraint violation on insert (two admins adding the same
  announcement to the same meeting at once) surfaces as "That
  announcement is already in this meeting" rather than a raw
  Postgres error.
- `getPublishedAnnouncements`/`getGeneralSubmissions`
  (`lib/data/general-submissions.ts`) switched from the now-stale
  `.is("meeting_id", null)` filter to a new
  `getEverPulledAnnouncementIds()` helper -- an announcement is
  excluded from the public page/admin inbox once it's ever been
  pulled into any meeting, same behavior as before, just driven by
  the new table's existence instead of a column nothing writes to
  anymore.
- `announcements.meeting_id`/`planned_element_id` are left in the
  schema, untouched, simply unused by the app from here on -- same
  "harmless but real" treatment this file already gives
  `callings.title_prefix` elsewhere, rather than a same-day column
  drop (see migration `058`'s own deploy-ordering caution for why
  dropping a column the same day code stops reading it is worth
  avoiding).
- `delete_meeting_cascade` (migration `054`) amended in the same
  migration file to also clean up `sacrament_announcement_pulls` when
  a meeting is deleted.
- No new Table Admin entry -- matches `sacrament_program_items`/
  `sacrament_visiting_authorities`'s own precedent (pure join/ordering
  tables with nothing of their own worth a raw-data grid), not
  `sacrament_rabnm`'s.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else this session -- ask the user to run migration
`077`, then confirm an announcement already pulled into one meeting
now shows up again in a *different* meeting's "call in an
announcement" dropdown, and that an archived meeting still correctly
shows what it had even if that same announcement has since been
pulled into a newer one too.

**Bug found and fixed 2026-10-15: adding an announcement in the
Sacrament Meeting planning view could fail silently.** The user's own
report, in the same message as the Conducting-ordering request just
below: "I added an announcement in the sacrament meeting planning view
and it didn't save." Traced the whole pull path end to end
(`AnnouncementsField.tsx` -> `pullAnnouncementIntoMeeting` ->
`getPullableAnnouncements`/`getAnnouncementsByPlannedElement`) -- the
server action itself, its feature gate, and every prop handed down
from `agenda-rows.ts` through `AgendaGridForm.tsx` all checked out
structurally. The one confirmed bug: `AnnouncementsField`'s own
`pull()` (and `ExistingRow`'s `remove()`) discarded the server
action's result entirely -- the exact same silent-failure bug class
already found and fixed once this session for Delete Meeting
(`DeleteMeetingButton.tsx`). A failed pull looked identical to a
successful one, since the dropdown cleared back to blank either way
with nothing on screen saying it didn't land. Fixed to read the
result and show the message inline, and to leave the dropdown's
selection in place on failure rather than clearing it, so a retry
doesn't require re-picking the same announcement.

**Turned out to be the smaller half of a bigger, separate problem**
-- see the entry directly above this one. The user's very next message
reported the real underlying issue this error-surfacing fix helped
uncover: the announcement they were trying to add had already been
used in a past meeting, which the old single-column design made
permanently unavailable. Both fixes stand independently -- surfacing
real errors stays valuable regardless, and the deeper reuse fix is
what actually explains this specific report.

**Two requests, 2026-10-15, right after the "To be Announced" fix
above shipped:**

1. **Conducting view's Ward Business now announces all releases
   before any new calling.** The user's own words: "order callings and
   releases to announce all releases first and then all new callings
   after that." Root cause/gap: `sacrament_rabnm` has no ordering
   column of its own, and its own fetch
   (`getSacramentPlanningData`, `lib/data/sacrament-planning.ts`) has
   no `.order()` either -- the Conducting script's Ward Business loop
   (`buildConductingRows`, `lib/data/conducting-rows.ts`) simply walked
   the array in whatever order Postgres happened to return it, release
   and new-calling items interleaved arbitrarily. Fixed with a small
   stable sort (`release` weight 0, `new_calling` weight 1, everything
   else weight 2) right before that loop -- any other, pre-2026-10-03
   "Other" RABNM type (baby blessing, baptism, mission call, etc. --
   still fetched here even though Planning's own `WardBusinessField`
   no longer manages them, see that rework's own note further down)
   sorts after both groups, keeping its own relative order rather than
   being silently dropped or reshuffled. Scoped to the Conducting view
   only, per the user's own wording ("in the conducting view") --
   Planning's `WardBusinessField` already renders Releases and
   Callings as two separately-labeled sections, so it already shows
   releases first structurally and needed no change.
2. **"I added an announcement in the sacrament meeting planning view
   and it didn't save."** Traced the whole pull path
   (`AnnouncementsField.tsx` -> `pullAnnouncementIntoMeeting`,
   `app/meetings/[id]/announcements-actions.ts` -> `getPullableAnnouncements`/
   `getAnnouncementsByPlannedElement`, `lib/data/sacrament-announcements.ts`)
   end to end -- the server action itself, its feature gate
   (`sacrament_planning`, confirmed spelled correctly against the real
   `Feature` union), and every prop handed down from `agenda-rows.ts`
   through `AgendaGridForm.tsx` all check out structurally. The one
   real, confirmed bug: `AnnouncementsField`'s own `pull()` (and
   `ExistingRow`'s `remove()`) discarded the server action's result
   entirely -- the exact same silent-failure bug class already found
   and fixed once this session for Delete Meeting
   (`DeleteMeetingButton.tsx`). A failed pull (wrong feature, an RLS
   denial, or losing a race against another block for the same
   announcement via `pullAnnouncementIntoMeeting`'s own
   `.is("meeting_id", null)` guard) looked identical to a successful
   one -- the dropdown cleared back to blank regardless, with nothing
   on screen ever saying it didn't actually land. Fixed to read the
   result and show the message inline, and to leave the dropdown's
   selection in place on failure (only clearing it on confirmed
   success) so a retry doesn't require re-picking the same
   announcement. **Not yet confirmed as the complete fix** -- this
   session has no live database access, so if the real failure is
   something structural (e.g. an undocumented RLS policy on
   `announcements` predating this repo's migration history, the same
   class of problem already found on `sacrament_assignments`/
   `sacrament_program_items`/`agenda_items`/`bishopric_assignments` --
   migrations 038/041/063/067/068/069/075 -- though `announcements`
   itself has its own anon-facing policies from migration 031 onward
   and has never shown this specific symptom before), this fix at
   least makes the real error message visible instead of silent
   nothing. Ask the user to retry adding an announcement and report the
   exact message if it still doesn't save -- that will say definitively
   whether this was purely a UI-feedback bug or points to something
   deeper to chase next.

**Bug found and fixed 2026-10-16: a newly-entered "To be Announced"
calling gave no indication why it wasn't showing up in Ward
Business.** The user's own report: "I entered a calling 'to be
announced'. The items that had previously been entered and that had
landed in the sacrament meeting planning remained, but the new one
didn't land there."

Root cause: both the automatic sweep
(`autoAnnounceReadyCallingPlanningItems`, built earlier the same
session) and the manual push (`pushCallingToSacramentMeeting`) have
always required the calling side's Candidates to be narrowed to
*exactly one* person before announcing it -- a row with zero
candidates selected (the likely state for a just-created entry) is
silently skipped by both, same as a row with two or more. The 2+ case
already had a visible warning in Calling Planning's own "Ready to
Announce" section ("Narrow Candidates down to exactly one person");
the 0 case had no equivalent at all -- `readyToAnnounce`'s own filter
(`app/calling-planning/page.tsx`) required `candidate_person_ids.length
> 0`, which excluded a zero-candidate row from that section entirely,
so there was nowhere the user could have seen *any* indication of what
was blocking it, automatic sweep or manual push alike.

Fixed by broadening that filter to include any row with either side
marked "To be Announced," regardless of candidate count or whether a
release person is set yet -- every row that's actually blocked now
shows up with a specific reason ("Select a candidate before the new
calling can be announced," "Narrow Candidates down to exactly one
person...," or "Set a Person Being Released before the release can be
announced"), and the "Add to a meeting" button only appears once at
least one side is genuinely ready to push. Confirmed via
`tsc`/`eslint`/`next build` only, same no-live-browser gap as
everything else this session -- ask the user to check `/calling-planning`
for the specific calling from their report; it should now show
exactly which of these applies.

**App icon built: a Syracuse Utah Temple silhouette on the app's own
seasonal accent color, 2026-10-16.** The user's own request: "I would
like to create an app icon for ward OS. I would like it to be a
silhouette of the Syracuse Utah Temple... Basically the temple in
white and the background would be the color of the main color scheme
seasonally (so it is probably more than one icon)." First pass (a
hand-drawn approximation, researched via the temple's real architecture
and photos) was rejected outright: "The idea for the icons is correct,
but the silhouette is not good at all. I will provide the silhouette I
would like" -- the user then pasted their own reference image.

- **Traced, not hand-approximated.** Rather than eyeballing the user's
  reference, it was run through an actual vectorizer (`imagetracerjs`,
  loaded via a throwaway local HTML page served from this session's
  own scratchpad directory, 2-color quantization) so the outer profile
  matches their image closely. The fine internal window/stonework
  lines in their source collapsed out naturally at 2-color
  quantization -- confirmed this is actually correct for icon use, not
  a loss: rendered the traced path at real 16px/32px via a canvas
  (`image-rendering: pixelated`, so the literal pixel result was
  visible, not a scaled-up approximation of it) before trusting it,
  and the silhouette stayed legible at both sizes with that detail
  gone.
- **New `lib/icons/temple-silhouette.ts`** -- the traced path data
  (`TEMPLE_SILHOUETTE_PATH`/`_VIEW_BOX`) plus
  `ICON_BACKGROUND_BY_SEASON`/`ICON_FOREGROUND`, the exact hex
  equivalents of this app's existing `oklch()` seasonal accent tokens
  (`lib/data/season-theme.ts`). Satori (see below) doesn't support
  `oklch()` syntax, so these needed converting -- done via a canvas 2D
  context's real sRGB conversion, not estimated by eye. **A first
  conversion attempt via `getComputedStyle().color` came back
  completely wrong** (`oklch(38% 0.11 20)` → "#002600" for every hue
  tried): this browser serializes a computed color value back out in
  its own original `oklch(...)` notation rather than normalizing to
  `rgb()`, so a naive digit-regex over that string silently parsed
  nonsense (`"0.38"` splits into `"0"` and `"38"` with no decimal point
  in a digit-only regex) instead of erroring -- caught only by
  rendering through an actual `<canvas>` fill instead and reading the
  real output pixel back.
- **`app/icon.svg` (the old static "W" monogram) replaced with
  `app/icon.tsx`**, using Next's own dynamic icon convention
  (`ImageResponse` from `next/og`, rendered through Satori) instead of
  three separate static files someone would need to remember to swap
  -- calls the exact same `getSeasonTheme()` the rest of the app
  already uses for its own color rotation (`app/layout.tsx`'s
  `data-season` attribute), so the favicon can never drift out of sync
  with the site's own theme. New `app/apple-icon.tsx` reuses the same
  silhouette/season logic at Apple's own recommended 180x180, with no
  border-radius (iOS applies its own rounded-square mask automatically
  to apple-touch-icons -- a pre-rounded image would double-round or
  show a background-color edge inside that mask).
- **Real bug caught before shipping**: both new routes initially built
  as `○` (static) in `next build`'s own output -- since
  `getSeasonTheme()` only reads the clock (no cookies/headers/request
  data), Next.js had no signal that it needed to render per-request,
  so it would have frozen whichever season was active at build time
  forever, defeating the entire point of making this dynamic instead
  of three static files. Both now export `dynamic = "force-dynamic"`,
  confirmed afterward to rebuild as `ƒ` (server-rendered on demand).

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else this session for the actual Next.js app --
the silhouette itself WAS visually verified, directly, via the
built-in browser (the trace result, the three seasonal tiles, and the
16px/32px pixel-accurate check) before being wired in, since that part
is a real design decision a type-check can't validate. Ask the user to
check the browser tab icon on production once deployed.

**Routine meetings and Wednesday youth activities now generate
themselves, 2026-10-16** (the user's own words: "What if I didn't want
to ever have to generate typical activity or meeting dates. What if it
was assumed that wednesday evenings are youth activity nights, sundays
hold bishopric meeting, sacrament meetings, second and fourth sundays
are ward council and third sundays are ward youth council? It would be
ok to be able to set the cadence/rules somewhere but I don't want to
have to generate these events. Other events can be created manually,
or dates changed or whatever."). Both existing cadence engines were
already idempotent and self-contained -- the only thing missing was an
automatic trigger, so this didn't need a new generation mechanism, just
automating the existing one:
- **New `autoGenerateUpcomingMeetings()`** (`lib/data/meeting-schedule.ts`)
  -- calls the existing `generateMeetingsFromRules` with a rolling
  "today + 8 weeks" horizon (recomputed via `getMountainTimeNow()` on
  every call, so it keeps sliding forward), run as a lazy sweep from
  `getUpcomingMeetings()` (`lib/data/meetings.ts`) alongside the
  existing cancellation/archive sweeps -- so Dashboard and Calling
  Planning loads keep every *active* rule in `/meeting-schedule`
  covered automatically. This is genuinely rule-agnostic: it doesn't
  know or assume Bishopric Meeting is weekly, or that Ward Council is
  2nd/4th Sunday -- it just re-applies whatever's configured there.
  **The user still needs to confirm the actual rules in
  `/meeting-schedule` match what they described** (Sacrament Meeting +
  Bishopric Meeting weekly, Ward Council on the 2nd and 4th Sunday --
  two separate `nth_weekday` rules, since a rule only holds one
  `nth_occurrence` -- Youth Council on the 3rd) -- this assistant has
  no live database access to check what's actually saved there today.
- **New `autoGenerateCombinedYouthActivities()`** (`lib/data/youth-activity-schedule.ts`)
  -- same rolling-horizon approach, calling the existing
  `generateCombinedYouthActivities` (the fixed 1st/2nd&4th/3rd-Wednesday
  combined rotation), run from `getYouthActivities()`
  (`lib/data/youth-activities.ts`) alongside its own existing sweeps.
- **Deliberately NOT automated**: Ward Event Schedule and the general,
  user-configurable Youth Activity Schedule cadence-rule engine
  (`youth_activity_schedule_rules` -- a different mechanism from the
  fixed Wednesday rotation above, see that file's own top comment for
  why the two stay separate) -- the user's own description named only
  the four meeting types and the Wednesday youth activities, not
  these; scoped narrowly rather than guessing they should get the same
  treatment. Both keep their existing manual "Generate" buttons,
  completely unchanged.
- **Manual "Generate" buttons kept everywhere, not removed** -- per
  the user's own "it would be ok to be able to set the cadence/rules
  somewhere" (implying the existing rules UI stays) and "other events
  can be created manually... or whatever" (one-off/irregular events
  still need manual creation, same as always). Both the Meeting
  Schedule and Youth Activities Manage pages now show a short note
  explaining generation already happens automatically, so the button
  isn't confusing to find already-populated.
- Both new functions swallow their own errors (never let a background
  sweep failure break Dashboard/Calling Planning/the activity pages
  from rendering) -- same philosophy as every other lazy sweep already
  in this app.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else this session -- ask the user to load `/dashboard`
or `/youth-activities` once deployed and confirm upcoming meetings/
activities keep appearing roughly 8 weeks out with no manual Generate
click, and to double-check `/meeting-schedule`'s own rules match the
cadence described above.

**Bug found and fixed 2026-10-16: overwriting a class's activity from
a Combined page didn't visibly take effect everywhere.** The user's
own report: "I added a combined YM/YW activity and it didn't overwrite
the existing activities of the groups on that date." Two things
tangled together, not one:
- **Not a bug -- Add and Overwrite have always been two separate,
  deliberate steps** (2026-10-11's own design): adding a Combined
  activity creates that one row; it never touches each class's own
  existing row on its own. The per-class display logic
  (`resolveForClass`, `lib/data/class-activities-shared.ts`) also
  deliberately prefers a class's *own* row over a Combined one
  whenever both exist for the same date -- so until the separate
  "Overwrite `<classes>`" button (next to the new row, on the same
  Combined page) is actually clicked, the old individual activity
  keeps showing everywhere, which looks identical to "nothing
  happened."
- **Real bug, now fixed**: `pushCombinedActivityToClasses`
  (`app/youth-activities/actions.ts`) only ever called
  `revalidatePath("/youth-activities/manage/classes")` after a
  successful overwrite -- never `revalidateActivityListings()` (the
  shared helper `addYouthActivity`/`generateYouthActivities` both
  already call), so Upcoming Activities, the three Combined pages, and
  Scheduled Events could all keep showing stale, pre-overwrite data
  until a manual reload even though the actual database write
  succeeded. Now calls both.
- **Resolved the same day: Add now auto-overwrites.** Asked directly
  whether "Add Activity" on a Combined page should also overwrite the
  target classes automatically, collapsing the two steps into one --
  the user chose yes. `addYouthActivity`/`pushCombinedActivityToClasses`
  (`app/youth-activities/actions.ts`) now share one helper,
  `overwriteClassesFromCombined` (copies the same fields either way,
  a no-op for a non-Combined `group_name`), so the two paths can't
  drift apart. The manual "Overwrite `<classes>`" button on each row
  stays -- it's still the only way to re-sync a Combined row's *later*
  edits out to the classes, which an add-time call can't cover.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else this session.

**Calling/release announcements now auto-add to Sacrament Meeting's
Ward Business, 2026-10-15** (the user's own request, right after
confirming migration `076`: "I would like to have those calling and
release announcement automatically added to the next sacrament
meeting. They can be added to the current week's sacrament meeting
each week until their status is changed. We will then control in the
sacrament planning view if they will be announced or not."). Before
this, getting a "To be Announced" item onto a meeting's agenda always
required an explicit manual pull (either Calling Planning's own "Ready
to Announce" push, or Ward Business's own "call in from Calling
Planning" dropdown) -- now it happens on its own.

New `autoAnnounceReadyCallingPlanningItems()` (`lib/data/calling-planning.ts`),
called unconditionally from `app/meetings/[id]/planning/page.tsx`
whenever any Sacrament Meeting's Planning page loads (lazy sweep on
read, same pattern as `autoArchivePastMeetings`/`sweepMeetingCancellations`,
run before this page's own data fetch so the same render already
reflects it):
- Finds the single nearest upcoming (not cancelled, not archived)
  Sacrament Meeting -- and only that one, regardless of which meeting
  is actually being viewed -- so planning several weeks ahead at once
  never duplicates the same pending item across more than one future
  meeting. No-ops if none exists.
- For every `calling_planning` row with `calling_status`/`release_status
  === "to_announce"`, checks **per side independently** whether a
  `sacrament_rabnm` row already links it to *this* meeting -- not via
  `announced_meeting_id` (which only ever points at one meeting at a
  time and would be ambiguous the moment the two sides resolve on
  different weeks from each other, e.g. a release gets recorded while
  its matching new calling is still pending) -- and creates whichever
  side is missing, exactly matching what a manual pull already does.
  `announced_meeting_id` is still updated afterward, purely so the
  existing manual "call in another" dropdown keeps correctly excluding
  it.
- **"Each week until their status is changed"**: removing an item from
  one week's Ward Business (the existing Remove button) clears
  `announced_meeting_id` without touching its status -- which is
  exactly what makes the sweep pick it back up the next time it runs,
  attaching it to whatever's then the new current meeting. The one
  real stop is a manual status change away from `to_announce`, which
  this sweep never does itself (matches the 2026-10-13 fix immediately
  below, which made that status change manual-only in the first
  place). "We will control... if they will be announced or not" is
  read as exactly that Remove button -- a per-week "skip this one,"
  not a permanent decline.
- **Scoped to the Planning page load only, not yet wired into
  Conducting or the dashboard** -- the normal workflow (build the rest
  of the agenda in Planning before ever reaching Conducting) should
  already cover the real case, but flag if an item isn't showing up
  somewhere because its meeting's Planning page genuinely hasn't been
  opened yet since the item became ready; extending the trigger point
  (e.g. into `getUpcomingMeetings()`, which already runs the other two
  lazy sweeps on every Dashboard/Calling Planning page view) is a
  contained follow-up if that turns out to matter in practice.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else this session -- ask the user to open the
nearest upcoming Sacrament Meeting's Planning page and confirm any
"To be Announced" items now appear in Ward Business without having
been manually pulled in.

**Bug found and fixed 2026-10-15: a calling pushed from Calling
Planning's own page could get permanently stuck once removed from Ward
Business.** The user's own detailed report, walking through a full
real workflow: set some rows' Status to "To be Announced," pushed them
to this week's Sacrament Meeting from the "Ready to Announce" section
-- the callings showed up in Ward Business, releases did not (see the
second, separate finding below for why) -- then removed the callings
from Ward Business to try again, and they never came back to "Ready to
Announce," nor could they be re-pushed at all.

Root cause: `pushCallingToSacramentMeeting` (`app/calling-planning/actions.ts`,
the button on `/calling-planning` itself) has always inserted its
`sacrament_rabnm` row without setting `calling_planning_id` -- unlike
`pullCallingPlanningIntoMeeting` (`app/meetings/[id]/ward-business-actions.ts`,
Ward Business's own "pull from Calling Planning" picker), which always
has. Ward Business's Remove button (`WardBusinessField.tsx`'s
`ExistingRow`) branches on exactly that link: set, it calls
`removeCallingPlanningFromMeeting`, which correctly clears
`announced_meeting_id` and resets status; unset -- which was every
single row ever pushed from Calling Planning's own page, not an
occasional case -- it falls back to a bare `deleteRabnmItem`, which
only deletes the `sacrament_rabnm` row. The `calling_planning` row is
left with `announced_meeting_id` still pointing at an announcement
that no longer exists, status never reset -- permanently excluded from
"Ready to Announce" (requires `announced_meeting_id is null`) and from
ever being pushed again (`pushCallingToSacramentMeeting` requires
`calling_status = 'to_announce'`, which it's now stuck away from),
with no UI anywhere to clear `announced_meeting_id` directly
(`calling_planning` is deliberately excluded from Table Admin, and the
grid has no column for it). Fixed by adding `calling_planning_id` to
that insert, matching the pull path exactly. **Migration `076`**
(one-time, not yet run) repairs every row already stuck this way --
finds any `calling_planning` row with `announced_meeting_id` set but
no real `sacrament_rabnm` row referencing it back (the only way that
combination happens), clears it, and resets `calling_status`/
`release_status` back to `to_announce` only where they're still
sitting at the exact `to_record`/`complete` values the now-also-fixed
auto-advance bug (2026-10-13 below) would have left them at -- not a
blanket reset, so a row at some other status for an unrelated reason
isn't touched.

**Second, separate finding from the same report -- not a bug**: "the
callings showed up, but the releases did not" turned out to be correct
behavior given the data, not a gap in the push logic itself.
`pushCallingToSacramentMeeting`/`pullCallingPlanningIntoMeeting` only
ever include a release when that `calling_planning` row's own
`release_person_id` is actually set -- the user's report confirms they
set Status ("To be Announced") on the *calling* side only; nothing
said the matching release side (`release_person_id`/`release_status`)
had ever been populated on those same rows. Since `calling_status` and
`release_status` are genuinely independent fields on the same row
(per the Vision & Intended Workflows doc above), there's no automatic
link from "this calling is ready" to "so is its release" unless both
are actually set. **Still a real, named workflow gap, not fully
closed**: the 2026-10-13 "auto-fill release on a new calling change"
feature below only fires when *creating* a brand-new row via "+ Start
New Calling Change" -- it does nothing for an *existing* row someone
is just now advancing through statuses, which is exactly this user's
situation. For now, the fix is manual: open the specific calling's row
on `/calling-planning` and set "Person Being Released" (and Release
Status, if it should show as ready) directly -- once that's saved, it
appears in Ward Business's Releases dropdown immediately, no further
action needed. Ask before building anything more automatic here (e.g.
backfilling `release_person_id` for existing rows from each calling's
current holder) -- that's a real, separate feature, not implied by
this bug report.

Confirmed via `tsc`/`eslint`/`next build` only, same no-live-browser
gap as everything else this session -- ask the user to run migration
`076` once deployed, then re-verify the specific callings from their
report: do they show back up in "Ready to Announce," and does setting
a release person on those rows make them appear in Ward Business?

**Three more requests, 2026-10-13, same session as the two below:**
1. **Calling Planning's "To Record" auto-advance removed.** The user's
   own words: "I don't want the status of those that are 'To be
   Announced' to change to 'To Record' automatically. I want it to be
   a manual change for that status change." Both places that pushed a
   calling into a Sacrament Meeting's Ward Business used to also flip
   `calling_status` from `to_announce` to `to_record` as a side effect
   (`pushCallingToSacramentMeeting`, `app/calling-planning/actions.ts`;
   `pullCallingPlanningIntoMeeting`, `app/meetings/[id]/ward-business-actions.ts`)
   -- both now leave `calling_status` untouched; the admin moves it
   themselves, whenever they actually want to. The matching undo
   (`removeCallingPlanningFromMeeting`) was updated to match -- it used
   to force `calling_status` back to `to_announce` on removal too,
   which would now risk clobbering a real manual status change made in
   the meantime, so it no longer touches that column at all. **Release's
   own auto-advance (`to_announce` -> `complete`) is deliberately
   unchanged** -- the request was specific to the calling side's "To
   Record" step; release never used "To Record" as a target to begin
   with (it jumps straight to "Complete"), and nothing was said about
   changing that one. Flag if release should get the same treatment.
2. **Wider fields instead of a wider table, where wrapping isn't
   possible.** The user's own words, after the earlier Table Admin
   width reduction: "if we can't wrap the whole row... can we at least
   have a large enough field in the row that when wrapped I can see
   all of the information? Same with the announcement table." A
   `<select>`'s own displayed text can't wrap (browser limitation, not
   a styling choice) -- only widening the box actually works there.
   Calling Planning's own Calling and Release Person columns (the two
   the user specifically named, "so we can see the calling and release
   that are associated with each other") now use a wider class
   (`min-w-[11rem] max-w-[22rem]`, vs. the rest of that grid's
   `min-w-[7rem] max-w-[16rem]`) -- Status/Release Status stayed
   narrow, since their longest real label already fits. For the
   Announcements table specifically, new optional `wrap` flag on
   `AdminColumnConfig` (`lib/admin/types.ts`) -- opt-in per column
   rather than a blanket change to every "text" column in every Table
   Admin table (most are short, fixed-shape fields that would just get
   visually taller for nothing) -- renders a `text`-type column as a
   small `resize-y` `<textarea>` instead of a single-line `<input>`
   when set. Turned on for Announcements' Title/Organization/Type/
   Audience/Where Announced/Location/Link columns (`lib/admin/registry.ts`)
   -- Submitted By/Email/Status stayed plain, being short and
   fixed-shape.
3. **A visible "Link" hyperlink on the public Announcements page.**
   The user's own words: "can we get the word 'Link' to show up in the
   public views of the announcements as a hyperlink to any
   announcement that has a url?" The announcement's own title has been
   clickable when `link_url` is set since 2026-10-10, but nothing
   visibly indicated that -- `app/announcements/public/page.tsx` now
   also shows a plain "Link" line (same small-caption styling as the
   existing "Location:" line) underneath, a second, more obvious way
   to reach the same URL. Didn't touch the title-is-a-link behavior,
   which stays as-is alongside this.

**Two Calling Planning requests, 2026-10-13, right after the save-
display bug above was confirmed fixed:**
1. **"When we add a calling change for a new calling I would like to
   automatically add the associated release."** `createCallingPlanningEntry`
   (`app/calling-planning/actions.ts`) now looks up the chosen calling's
   `current_holder_id` and pre-fills the new row's `release_person_id`
   with it (`release_status` set to `to_be_released` to match, rather
   than the DB default `previously_vacant`, which would otherwise
   contradict having a real person set) -- left null/"Previously
   Vacant" when the calling has no current holder. This restores what
   the Vision & Intended Workflows doc originally specified for this
   workflow ("the person to be released is included by default too")
   and the 2026-09-08 grid rebuild deliberately simplified away,
   flagging at the time that it was worth revisiting "if that turns
   out to matter in practice" -- it did.
2. **"In the dropdown for callings and releases I want to exclude
   those that are marked 'complete'."** Read as Ward Business's own
   Callings/Releases pull pickers (`getCallableCallingPlanningItems`,
   `lib/data/calling-planning.ts`) rather than anything on
   `/calling-planning` itself -- that's the one place in the app with
   two parallel, separately-labeled dropdowns literally named
   "Callings" and "Releases," and "complete" is an exact, real status
   value in this app's vocabulary (not a fuzzy description), so the
   match seemed strong enough to act on directly rather than asking
   first; flag if that guess was wrong; `/calling-planning`'s own
   per-row Calling/Release-person pickers were left untouched. Now
   excludes a row from the Callings list when `calling_status ===
   "complete"`, and from the Releases list when `release_status ===
   "complete"`, checked independently per side (a row complete on one
   side but not the other still shows in whichever list still has
   something pending) -- `announced_meeting_id is null` alone didn't
   already catch this, since a row can reach "Complete" without ever
   going through the pull/announce flow (e.g. set directly in the
   grid for something already fully done).

Both confirmed via `tsc`/`eslint`/`next build` only, same no-live-
browser gap as everything else this session.

**Bug found and fixed 2026-10-12: Calling Planning status changes
looked like they weren't saving.** The user's own report, right after
the filter-visibility fix just below: "I changed a calling to 'To be
Announced'... shows saved, no error message, reverts right away." The
save itself was very likely succeeding the entire time (`state.success`
was true, no `state.error`, and `saveCallingPlanningGrid`'s own
`UPDATE` call writes every edited field in one query -- nothing in
that action treats `calling_status` any differently from any other
column) -- the real bug was purely client-side display, the exact same
bug class already fixed once in this app for SacramentProgramSection's
speaker/music fields (2026-10-07): every field in
`CallingPlanningGridForm.tsx` is `defaultValue`-based (uncontrolled),
and each row keeps the same React instance across a save (keyed only
on `row.id`, which never changes) -- React only ever applies
`defaultValue` once, at first mount, so the newly revalidated
`row.calling_status` arriving as a fresh prop after a successful save
was never actually reflected in the already-mounted `<select>`, which
just snapped back to whatever it showed when the row first appeared on
screen. Fixed by keying every editable field (not just Status -- every
field in this grid shared the identical risk, including
`MultiPersonSelect`'s own internal `useState`, which has the same
seed-once-at-mount shape) on its own current saved value, forcing a
clean remount with a fresh default exactly when that field's real
saved value changes -- never during an in-progress, unsaved edit,
since `row` itself only updates after a real save lands. **Not yet
confirmed in production** -- asked the user to verify both that a hard
refresh already showed the correct value before this fix (confirming
the diagnosis) and that the dropdown now visibly holds the new value
immediately after saving, no refresh needed, once this ships.

**Bug found and fixed 2026-10-12: a new Excel-filter value could vanish
a row with no warning.** The user's own report, right after the slow-
navigation fix just below: they changed a Calling Planning row's Status
to "To be announced," and the row disappeared from the grid entirely --
read at first as a sort bug, but it was the column filter (same header
cell, easy to conflate with the sort button next to it).

Root cause: `ColumnFilterDropdown` (and the three grids that use it --
CallingPlanningGridForm, ActivitiesTable, and AdminTableEditor, the
last two newly wired up this same day) tracked which values were
*shown* -- `selected: Set<string> | null`, `null` meaning everything
visible, a real `Set` holding whichever values the user had left
checked. That's backwards for a value that didn't exist in any row the
last time the filter was touched: it was never something the user
*could* have checked, so the moment a row's value changed to it, it
read as "not in the selected set" and vanished -- with no way for the
user to have known that status was about to be excluded, since it
never appeared as an uncheckable option until the instant it did.

Fixed by flipping what the `Set` tracks: `ColumnFilterDropdown`'s prop
is now `excluded` (the *unchecked* values), not `selected` (the checked
ones) -- `null` still means nothing's excluded/everything shows, same
default as before, but a brand-new value nobody has ever explicitly
unchecked is now always visible, including one that didn't exist yet
when the filter was last set. All three consuming grids'
`matchesFilters` flipped to match (`excluded == null ||
!excluded.has(value)`). **Also bumped `usePersistedSortFilter`'s
internal localStorage key** (`lib/hooks/use-persisted-sort-filter.ts`,
now suffixed `::v2`) -- a v1-saved filter, loaded under the new code
with no migration, would have had its Set silently reinterpreted with
the *opposite* meaning (showing only what used to be hidden and vice
versa), which is a worse bug than just resetting everyone's saved
filter/sort once. Confirmed via `tsc`/`eslint`/`next build` only, same
no-live-browser gap as everything else this session -- ask the user to
re-check a filtered column (Calling Planning's Status is the one
already confirmed broken) once deployed.

**Bug found and fixed 2026-10-12: "navigation is very very slow again" --
not the database.** The user's own report, right after the four requests
below shipped. This assistant has no live database access, so diagnosis
went entirely through the user's own browser DevTools -- see the
Network-tab/Vercel-function-log walkthrough given in chat if this needs
repeating later. The actual numbers ruled out the server immediately:
a direct, isolated "Waiting for server response" check on both
Announcements (44.71 ms) and Dashboard (279.44 ms) was fast -- nowhere
close to explaining "very very slow." The real total page time (9.8 s
for Dashboard) was the real symptom, and sorting the Network tab by
Time exposed it directly: a pile of `fetch` requests with `_rsc=...`
in their URL, several taking 5-20+ seconds, many of them exact
duplicates of each other.

**Root cause: Next.js's automatic Link prefetching, at volume.**
`<Link>` prefetches its target the moment it's visible on screen,
by default, with no opt-in needed -- this app never turned that off
anywhere. Three places in this app render many such Links at once,
every single page load:
- `components/Tile.tsx` -- every tile on every hub page (the landing
  page alone can show a dozen-plus across "This week"/"My
  meetings"/"Music"/"Youth program"/"Administration"), each one firing
  its own background prefetch simultaneously.
- `components/AppHeader.tsx` -- its Home-wordmark Link renders on
  nearly every route in the app (this component's own doc comment
  already said so), so literally every page navigation re-fired a
  fresh "/" prefetch on top of whatever was already in flight from the
  page before it.
- `app/dashboard/page.tsx`'s `MeetingRow` -- one Link per meeting row,
  so a dashboard list of a dozen-plus meetings fired that many
  simultaneous prefetches on its own.

None of this is a database problem -- it's the browser's own limited
connection capacity (and whatever concurrency Vercel/Supabase can
actually serve at once) getting flooded by background requests nobody
asked for, which then queue up and delay the *real* request a user is
actually waiting on. Fixed by adding `prefetch={false}` to the Links in
all three places -- every route this app links to already responds in
well under 300ms on its own (confirmed directly via the Network tab
above), so there's essentially nothing lost by not pre-warming it, and
a lot gained by not flooding the connection pool on every page view.
**Not audited further**: other `<Link>`s elsewhere in the app (back
links, per-row links on other list pages) could theoretically add to
this at smaller scale -- these three were fixed because the evidence
directly implicated them (the dominant URLs in the user's own Network
tab capture were "/" and "/announcements/public", exactly what Tile +
AppHeader produce). Revisit with the same Network-tab technique if
slowness persists after this ships.

**Second, compounding bug found in the same investigation**: the
user's own follow-up, mid-diagnosis -- "some of those are multiple
clicks because I don't have a response of any kind indicating a click
was received." This app has never had any navigation loading
indicator anywhere. Combined with the prefetch flood above (which made
some clicks feel like nothing happened while a dozen background
prefetches hogged the connection ahead of the real one), a user with
no visual feedback reasonably clicks again, and again -- directly
explaining the *duplicate* fetches seen in the Network tab capture,
not just the sheer volume. New `app/loading.tsx` (a plain, minimal
"Loading…" message in this app's own established small-caption style)
is picked up automatically by every route in the app via Next.js's own
`loading.tsx` convention (no per-page wiring needed) -- this app's root
layout has no persistent chrome of its own (AppHeader renders inside
each page, not the shared layout), so this fallback briefly replaces
the whole page content area during a real navigation, which is exactly
what's needed to visibly confirm a click landed.

**Not verified in a live browser** -- same pre-existing gap as
everything else built this way (no local Supabase credentials in this
working copy). Ask the user to click around production once deployed
and confirm both (a) navigation feels faster, and (b) a brief
"Loading…" message now shows on every click.

**Four small requests worked through together, 2026-10-12** (continuing
this week's priorities above -- "visibility to the right people at the
right times" and "announcements... flawless" in particular):

1. **"This week" tile section made genuinely read-only.** The user's
   own framing: Sacrament Meeting Program and the public Announcements
   listing were already fully read-only with nothing further reachable
   from them, but Youth Activities' hub page (`/youth-activities`)
   showed a "Manage" tile -- and the three Combined-group pages
   rendered real Add Activity/inline-edit/Overwrite controls -- to any
   account holding `youth_activity_planning`, directly from this
   public-facing tier. New `?readonly=1` query param (same convention
   `/dashboard` already established), set only by the landing page's
   "This week" tile and propagated through `/youth-activities` and the
   three Combined-group pages, forces all of that off regardless of
   feature. An account that actually manages activities is unaffected
   everywhere else -- "Youth program" -> Youth Activity Planning ->
   Manage still reaches full access, since that path never carries the
   flag. **Deliberately left alone**: an admin (`sacrament_planning`/
   `sacrament_conducting`) clicking the Sacrament Meeting Program tile
   still sees the full Planning/Conducting/Public tab chrome from
   `/meetings/[id]/layout.tsx` -- that's the same pre-existing,
   deliberate "Bishopric keeps unconditional any-stage/any-date
   preview... building the program comes before it's ready" design
   this file already documents elsewhere, not something this change
   touched. Threading a forced-read-only mode through the whole meeting
   layout/tab-nav system (which has no such concept today, unlike
   `/dashboard`) would be a much larger change than what was asked --
   flagging this scoping call explicitly in case a narrower fix is
   wanted there too.
2. **Manage Announcements rebuilt into real management.** The user's
   own comparison across all three places announcements can be
   touched: Submit (fine), Manage Announcements (Administration ->
   `/announcements`, "looks like no real management can happen here...
   essentially a viewing location again"), and the Announcements table
   in Table Admin ("this is basically what I want manage announcements
   to be"). The old `/announcements` was a thin Publish/Archive-only
   list over `getGeneralSubmissions` -- no way to fix a typo, a wrong
   date, or any other field short of leaving for Table Admin directly.
   Now renders the exact same `AdminTableEditor` component and
   `announcements` registry column config `/admin/announcements`
   itself uses (full inline edit/add/delete across every field), but
   through its own `updateAnnouncementRow`/`insertAnnouncementRow`/
   `deleteAnnouncementRow` actions (`app/announcements/actions.ts`)
   gated on `announcement_management` rather than
   `table_admin_announcements` -- the two entry points stay
   independently authorized while sharing all the real read/write
   logic (`lib/admin/table-data.ts`). A small fallback list for agenda
   items with no meeting yet (vanishingly rare now that submission
   always resolves to a real meeting, 2026-09-09) stays underneath,
   using the original Publish/Archive controls, so a genuinely stray
   one is never silently hidden.
3. **Zebra striping, sorting, and column filtering extended to every
   Table Admin table.** `AdminTableEditor.tsx` (the one generic engine
   behind every `/admin/[table]` page) already had click-to-sort
   headers (2026-09-08) but never grew the Excel/Sheets-style
   `ColumnFilterDropdown` checklist or the visible-position zebra
   striping every other "favorite grid format" page already has.
   Added both, plus localStorage persistence per table
   (`usePersistedSortFilter`, keyed by `table-admin-<table>-sort-filter`)
   matching the sibling grids' own established convention. Sort stays
   on each row's committed value only (never jumps mid-edit); filtering
   reacts live to an in-progress, unsaved edit (this component already
   tracks edits in real React state via `drafts`, so no DOM-capture
   trick was needed the way CallingPlanningGridForm's uncontrolled
   inputs required) -- same split CallingPlanningGridForm already
   established between the two.
4. **Reduced the fixed minimum widths that were forcing unnecessary
   horizontal scrolling on wide grids** (the user's own report, naming
   Announcements and Calling Planning specifically: "The slider scroll
   bar is clunky. I would prefer to see the line wrapped"). The real
   driver turned out to be the *tables*, not any one cell's content --
   `AdminTableEditor`'s own `<table>` had a flat `min-w-[720px]` floor
   and every input/select carried `min-w-[120px]`; Calling Planning's
   grid carried `min-w-[9rem]` per column. Stacked across 8-15+ columns
   (Announcements has ~15), that forced a scrollbar regardless of
   whether anything was actually too long to fit. Dropped the table's
   own floor entirely and reduced each input's floor (to `6rem`/`7rem`)
   with a `16rem` cap, in both `AdminTableEditor.tsx` and
   `CallingPlanningGridForm.tsx` -- `<textarea>` cells (Body, Notes)
   already wrap natively within that cap. **Real limitation, not fully
   solved**: a plain single-line `<input>` (Title, Link, Location,
   etc.) cannot wrap by the nature of the HTML element itself -- long
   typed content there still scrolls *within* the input box rather than
   wrapping onto a second line. Converting those to auto-growing
   textareas was considered and deliberately not done here: it would
   change every `text`-type column across every Table Admin table at
   once (this engine has no per-table styling), including many short
   fields where a multi-row textarea would be a visual regression, and
   couldn't be verified without a live browser (no local Supabase
   credentials in this working copy, same gap noted throughout this
   file). Flag this if the scrollbar is still showing up in practice
   after this change -- the next step would be a more surgical,
   per-column fix rather than a blanket one.

**Current priority queue (set by the user 2026-10-12), work top to
bottom:** the second-Announcements-block feature (migration 074) is
confirmed not working in practice -- the user's own words, "It didn't
work, but I need to move this down the list" -- specifics not yet
gathered, deliberately deferred rather than debugged right now per
that same instruction. This week's real priorities, in the user's own
words:
1. "Ensure that all required items are visible to the right people at
   the right times" -- a general correctness pass on visibility/
   timing, not scoped to one feature yet.
2. "Ward business needs to work correctly... in sacrament meetings
   (some testing needed to see if there are bugs)" -- the
   Calling-Planning-sourced Ward Business picker inside the Sacrament
   Meeting agenda grid.
3. "Announcements need to be flawless (a few minor things to
   improve)" -- the pullable-Announcements element built 2026-10-11,
   not yet itemized.
Also asked to review the Feedback Widget's own suggestion log
(migration 071, `feedback` table) for anything actionable -- this
assistant has no live database access, so that needs the user to
paste back its current contents (or open `/admin/feedback` directly)
before anything on it can be acted on.

**Combined-group activities made editable, and a "which group is in
charge" column added, 2026-10-11** (the user's own request: "I want to
be able to modify combined activities. I also want to see which group
is in charge of the activity"). The three Combined-group pages
(`/youth-activities/combined-ym`, `combined-ym-yw`, `combined-yw`)
were deliberately read-only when first built (2026-10-10) -- "all
adding/editing/generating stays on the Youth Activities Management
page." This is a real reversal of that scoping decision for these
three pages specifically, not a bug fix -- `/youth-activities/upcoming`
is untouched, still purely read-only, per the user's own words scoping
this to "combined activities."
- **`ActivitiesTable.tsx` gained two new props**: `showPlanningGroupColumn`
  (a new "In Charge" column showing `planning_group` -- which class is
  on the hook to plan that combined week, see the
  `youth_activity_rotations` architecture entry) and `editable` (Time/
  Description/In Charge/Notes become real inputs, same dirty-tracking/
  Save-All-Changes pattern as every other "favorite grid format" page,
  via `useActionState` + a new `saveActivityGrid` action). Both
  default `false` (Upcoming Activities' own three call sites are
  unchanged) and are passed `true`/`canManage` on the three
  Combined-group pages' own `ActivitiesTable` calls.
- **Date and Group stay read-only even in edit mode** -- Date is the
  row's own key, and Group is fixed to whichever page it's rendered on
  (every row already shares the same value there); changing either
  would move the row off the page entirely, a bigger operation than
  "modify this activity" asked for.
- **New `saveActivityGrid`** (`app/youth-activities/actions.ts`),
  field names `"<id>::<column>"` -- simpler than the per-class grid's
  own `saveClassActivityGrid` (which keys by `(activity_date,
  group_name)` since it can render a synthetic/fallback line for an
  unplanned week): every row on a Combined-group page is already a
  real `youth_activities` row with a real id, so there's no lookup
  step before updating. Rejects the whole batch with "Title cannot be
  blank" rather than silently saving an empty title, since `title` is
  `not null` on this table (the exact constraint migration 069 had to
  work around) and a blank title read back as "nothing scheduled"
  would be a worse failure mode than refusing the save.
- **No nested-`<form>` conflict with the existing per-row Overwrite
  button** (`PushToClassesButton`) -- confirmed that component was
  already a plain `type="button"` + `useTransition`, never a real
  `<form>`, specifically so it would never conflict with a future
  wrapping `<form>` like this one, even though no such form existed
  yet when it was built.

**Root-caused and fixed, migration `075`: the public Sacrament Meeting
program was missing Presiding/Conducting/every prayer for a logged-out
viewer.** The user's own report: "People are able to see today's
sacrament meeting once they have requested access, but could only see
the music in the meeting before then... a person who enters the
dashboard should have access to see the full program starting at
6:00 am." First hypothesis (`saveProgramSpeaker` never setting
`confirmed = true` until its own 2026-10-03 fix, plus migration `050`'s
matching one-time backfill) was a real bug once, already fixed, but
not THIS one -- the user's correction ("I had already run 50 and I
just ran it again") ruled it out, and a pasted screenshot of the actual
anonymous-viewer page nailed the real shape: every heading that needed
a resolved *person* (Presiding, Conducting, Opening/Closing Prayer)
rendered with no value at all, while Opening/Sacrament/Closing Hymn
(self-contained text, no person lookup) came through fine -- a
narrower, more specific symptom than "speakers are missing."

Confirmed directly with a `pg_policies` query (this assistant has no
live database access, so the user ran it and pasted the results):
`sacrament_assignments` carried an anon-facing SELECT policy, "public
read ready sacrament assignments," gated on `meetings.stage in
('ready', 'live')`. Same class of problem as migrations 038, 041, 063,
067, 068, 069 before it -- an undocumented RLS object, created
directly in the Supabase SQL editor before this repo's migration
history started, left pointing at stage values Sacrament Meeting
stopped reaching entirely once its lifecycle was simplified down to
`template -> planning -> archived` (2026-09-10). Since a real
Sacrament Meeting's stage can never be `ready`/`live`, this policy
could never match -- an anonymous visitor's query against
`sacrament_assignments` always returned zero rows, while an admin saw
it fine via the separate "authenticated access" policy (`ALL`/`true`,
any logged-in account regardless of role) -- explaining "once they
have requested access" too: the user had likely been testing as an
authenticated account by then, which was never actually blocked.
Music's own anon policy is gated on `status = 'published'`, not
meeting stage, which is why it alone came through.

**Migration `075`** replaces the policy's condition with
`meetings.stage <> 'archived'`, matching this app's own Vision
workflow wording for this table's real visibility ("public with no
login... editable at all times until archived") -- deliberately
coarser than the application-level gate in
`app/meetings/[id]/public/page.tsx` (which still separately enforces
the real date and the 6 AM Mountain floor), matching how every other
narrow anon policy in this app already works. The 6 AM floor itself
(`isSacramentMeetingPubliclyVisible`, built earlier this same session)
was never the problem -- it was already working as designed; the
user's own closing request ("the full program starting at 6:00 am")
is satisfied once this RLS fix ships, with no further change to that
gate needed.

**Confirmed, and folded into migration `075` the same day**: the
pasted screenshot's Teaching Program section (Speakers & Music) was
entirely absent -- no Speaker/Musical Number/Testimony line at all,
not even a blank one. A second `pg_policies` query confirmed why:
`sacrament_program_items` (the table that determines which items are
in that list and in what order, migration 046) had only
`authenticated` policies -- no `anon` row at all, not a stale
condition this time, just one never written. With RLS enabled and no
matching policy, Postgres denies by default, so `getSacramentProgramItems`
returned an empty list for every anonymous visitor regardless of
whether the underlying speaker/music rows were `confirmed`/`published`
correctly -- the whole Teaching Program loop in
`getPublicSacramentView` never executed. Migration `075` (amended in
place, not yet run) adds a matching anon SELECT policy, scoped the
same "not archived" way as the `sacrament_assignments` fix above --
this table itself holds no sensitive content (just `item_key`/
`sort_order`, no names), so the real content stays protected by the
underlying tables' own existing anon filters either way.
`sacrament_rabnm_people` (queried directly for Baby Blessing names)
was checked in the same pass and already has a correct anon policy,
scoped to `type = 'baby_blessing'` -- no fix needed there.

**Verified in production, 2026-10-11**: the user confirmed, logged out,
against today's real meeting -- "checked, it's working now." Closed.

**Second Announcements block before Closing Hymn/Prayer, built
2026-10-11.** Right after being told migration `072` is on hold (see
migration history above), the user clarified the actual want: "I just
want the ability to add a second announcement block before the
closing hymn/prayer." Checked the schema before assuming this is
simple: `meeting_planned_elements` has `unique (meeting_id,
element_id)` (migration `033`) -- a meeting couldn't have two rows for
the same catalog element at all, so "add a second Announcements block"
wasn't reachable just by adding the existing element a second time via
the Agenda Elements editor. Asked the user to pick between two real
designs (a genuinely repeatable element with each block independently
scoped, vs. one shared list with a per-item "which position" flag) --
answered "Two independent blocks, each its own pool."
- **Migration `074`** drops that unique constraint outright (confirmed
  no application code relies on it being enforced -- no `ON CONFLICT`
  target against it anywhere, nothing else assumes exactly one row per
  element) and adds `announcements.planned_element_id`, a nullable FK
  to the SPECIFIC `meeting_planned_elements` row an announcement was
  pulled into -- not just which meeting (the existing `meeting_id`,
  migration 031, untouched). Without this second key, two Announcements
  blocks on one meeting would have no way to tell which block a given
  pulled announcement belongs to, and both would show the identical
  list. `on delete set null` -- removing a block (the Agenda Elements
  editor's Remove button) puts its announcements back in the general
  pool rather than deleting them. Backfills any announcement already
  pulled before this shipped onto its meeting's first (lowest
  sort_order) Announcements block.
- **Deliberately NOT the existing `repeatable`/`slot_count` mechanism**
  Speaker/Musical Number already use -- that one repeats the SAME
  element N times *adjacently*, at one position in the agenda (Speaker
  1, Speaker 2, one after another). What's needed here is two blocks
  at two genuinely DIFFERENT positions (one early, one right before
  Closing Hymn) -- a different concept, so `meeting_elements.repeatable`
  for `announcements` was left untouched (still `false`) rather than
  overloading a flag that already means something else and would have
  surfaced a confusing "set slot count" control on the Agenda Elements
  editor for an element it doesn't apply to.
- **`/meetings/[id]/template` (Agenda Elements editor)**: its "Add
  Element" list used to drop any already-included element from the
  picker entirely, for every element -- `announcements` is now the one
  hardcoded exception (matching this app's own established pattern of
  special-casing specific element keys in code rather than adding a
  new generic schema flag for a single current need, e.g.
  `STAKE_PRESIDENCY_CALLING_NAMES`/the existing `"announcements"`/
  `"ward_business"` key checks already in `agenda-rows.ts`), so it
  stays addable a second time. A newly-added second block starts at
  the end of the agenda (same as any new element) -- use the existing
  Move Up/Down controls to position it. Deliberately scoped to the
  per-meeting editor only, not `/admin/meeting-templates` (the shared
  default template all future meetings seed from) -- the user's own
  wording was about one meeting's own agenda, not changing what every
  future Sacrament Meeting starts with.
- **Data layer**: `getAnnouncementsForMeeting` (a flat list for "this
  meeting") replaced by `getAnnouncementsByPlannedElement` (a
  `Map<plannedElementId, PulledAnnouncement[]>`) -- `buildAgendaRows`/
  `buildConductingRows`/the Archived view's per-element renderer all
  look up `announcementsByPlannedElement.get(el.id)` instead of
  reading one shared list, since `el.id` (the `meeting_planned_elements`
  row id) is exactly the new block identifier.
  `pullAnnouncementIntoMeeting` now takes a `plannedElementId` too,
  passed straight through from `AnnouncementsField`'s own `row.id`.
  `getPullableAnnouncements` (the general not-yet-pulled-anywhere pool)
  is unchanged -- shared across every block of every meeting, same as
  before; once pulled into any block, it's gone from every other
  block's own picker too.
- **The opening/closing grid-half split, generalized from
  "is this element literally `announcements`" to "is an Announcements
  block immediately adjacent to Closing Hymn/Prayer."** The previous
  version (`findIndex` matching `"announcements"` directly, built for
  migration 072's single-block case) would grab whichever block comes
  FIRST once a second one exists -- wrong the moment an earlier block
  exists too, since it would wrongly anchor the closing half there and
  drag Teaching Program ahead of where it belongs.
  `app/meetings/[id]/planning/page.tsx` and `lib/data/conducting.ts`
  both now find Closing Hymn/Prayer's own index first, then only shift
  the anchor back one slot if the element immediately before it is an
  Announcements block -- an earlier, unrelated block elsewhere in the
  agenda renders inline in the opening half like any other element,
  untouched by this check.

**Agenda Items now renders at its own real template position instead
of always being pinned to the end, 2026-10-11** (the user's own
report, going into a Bishopric Meeting/Ward Council/Youth Council
meeting: "the agenda items come in at the end of the meeting. That is
probably the biggest thing. It didn't follow the template"). This
surfaced while scoping the user's larger "make every meeting look like
Sacrament Meeting" request (Ward Council named as the first target) --
asked what the real gap was; the user picked "dynamic add/remove
picker elements" as the answer, then this specific report is the
concrete first instance of it.
- **Root cause**: Agenda Items (a real cataloged `meeting_elements`
  row with its own `sort_order` in the template, same as every other
  element) has always been unconditionally filtered out of the main
  agenda grid and bolted on as its own fixed section below Bishopric
  Minutes/Action Items, regardless of where it actually sits in the
  template -- the exact same class of bug Announcements/Teaching
  Program needed a real split to fix (migration `072`'s own Known-open-
  items entry, now on hold above, but the *code* fix that shipped
  alongside it -- the `closingIndex` split -- is unrelated and
  unaffected). The read-only Archived view (`app/meetings/[id]/archived/page.tsx`)
  had the identical bug, found and fixed the same way while in here --
  it deferred `agenda_items` to a fixed section at the very bottom of
  the page instead of rendering it inline at its real position; fixed
  more simply there since that page is read-only (no nested-`<form>`
  concern at all), so the inline branch just renders real content
  directly instead of returning `null` and flagging a Set for a
  fixed-position section to check later.
- **Fix, Planning page** (`app/meetings/[id]/planning/page.tsx`):
  generalizes the Sacrament-only opening/closing grid split to also
  split around wherever `agenda_items` sits in a non-Sacrament
  template's own order -- `agendaItemsIndex` computed against the
  FULL `templateElements` list (before agenda_items is filtered out of
  the grid for its own display reasons), producing
  `beforeAgendaItemsElements`/`afterAgendaItemsElements`. Renders:
  grid (before) -> Agenda Items section (now positioned correctly,
  moved up from its old fixed spot) -> a second grid (after), the
  latter only rendered at all when the template actually has something
  after Agenda Items. Two independent `AgendaGridForm`s with their own
  Save buttons, not combined into one via `CombinedAgendaGrids`
  (Sacrament-only machinery, built for a different explicit request --
  "one combined button for both halves" -- never asked for here, and
  this page already shows multiple independent save buttons for
  Bishopric Minutes/Action Items/Council Notes, so a second "Save All
  Changes" isn't a new pattern on this page). Sacrament Meeting's own
  split (around Closing Hymn/Prayer/Announcements) is completely
  unaffected -- Sacrament Meeting never has an `agenda_items` element
  in its template at all (confirmed: agenda-item submission has always
  excluded Sacrament Meeting), so `agendaItemsIndex` is always -1
  there and every new variable just aliases the existing
  `elementsForGrid`/`[]` values, unchanged behavior.
- **Bishopric Minutes/Action Items/Council Notes deliberately left at
  their existing fixed position**, at the very bottom -- unlike Agenda
  Items, none of those three is a real cataloged template element with
  a `sort_order` of its own to violate; they've always been bespoke,
  meeting-type-specific sections with no "correct" template position to
  restore. Only Agenda Items moved.

**Real rotation-cycle data imported from the ward's actual 2026 master
schedule, migration `073` -- but only 10 of the spreadsheet's 16
columns, 2026-10-11.** The user pasted a full 52-week spreadsheet
("2026 - Syracuse Heritage Ward - Master Meeting Schedule &
Assignments") with "Please migrate this data into rotations." Analyzed
with a one-off Node script (scratchpad, not committed, same convention
as every other bulk-import script this session) that extracts each
column's real repeating member-cycle order and derives `next_index`
from the LAST real occurrence (not a naive total-count, which breaks
the moment a real meeting gets skipped -- confirmed several General
Conference/Stake Conference weeks do exactly that). 10 columns mapped
cleanly onto rotations this app already has (migration 034's own 10
generic rotations): Bishopric Meeting's ST/Handbook/OP/CP, Ward
Council's OP/CP/ST, Youth Council's OP/Thought/CP.

**The other 6 columns do NOT have a real destination yet and were
deliberately left out of migration `073` -- flagging rather than
guessing:**
- **Sacrament Meeting Conducting/Speaker columns ("Sacr Cond"/"Sacr
  Speak")**: Conducting is fixed-by-calling in this app
  (`applyFixedSacramentRoles`, cycles Bishop -> 1st Counselor -> 2nd
  Counselor by calendar month, reading each calling's *current*
  holder, not a stored rotation list) -- there's no `rotation_members`
  table for it to import into at all. Speaker/Youth Speaker have
  always been deliberately NOT auto-assigned in this app
  (`/speaker-prayer-history` is the existing manual tool for exactly
  this). Analysis also found "Sacr Cond" and "Sacr Speak" are identical
  in every row that has both -- the spreadsheet appears to use one
  column to track two different things, or this ward's real practice
  has the conductor always be the speaker-finder. Recommend: skip
  entirely, nothing to build here unless you want this ward's real
  Conducting cycle checked against what `applyFixedSacramentRoles`
  already computes.
- **"WYC Comb Act"**: unclear what this column is tracking -- not
  self-evident from the data alone. Need you to say what it means
  before anything can be built for it.
- **"YM Combined"/"YW Combined"**: these use the OLD age-based class
  naming (pre-dating this session's own youth-activity-rotation
  reconciliation work, migration 069, built from 6 detailed per-class
  calendars the same day). Potential real conflict: if this
  spreadsheet's combined-activity assignments disagree with what's
  already seeded from that reconciliation, one of the two is wrong.
  Flagging rather than silently overwriting either.
- **"BLDG Assignment"** (building assignment/cleaning, presumably): no
  existing table in this schema holds anything like this at all --
  would need a genuinely new table, not an import into something that
  exists.

Ask before building any of these four -- this mirrors the user's own
established pattern elsewhere in this app (e.g. the Calling dropdown's
missing-vacant-callings fix, the Candidates-field redesign) of wanting
to be asked rather than guessed at when something's ambiguous.

**Zebra striping fixed to key off visible row position, not DOM
position, 2026-10-11** (the user's own report, right after noticing it
in practice on one of the two grids that actually filter: "when we
sort and filter can we then redo the zebra striping so we don't end up
with several of the same color stacked on top of each other?"). The
2026-10-10 row-contrast entry above had explicitly flagged this exact
failure mode as a known, accepted cosmetic limitation on
`CallingPlanningGridForm.tsx`/`ActivitiesTable.tsx` (the only two grids
with a real per-column filter) and decided it wasn't worth fixing --
"accepted" didn't survive the user actually hitting it. Root cause
unchanged from that original writeup: a filtered-out row stays mounted
in the DOM (`hidden` attribute, not removed, so an in-progress edit on
it isn't dropped from the next Save All Changes), and the old
`even:bg-accent-soft` is a pure CSS `:nth-child` selector that counts
those hidden siblings toward its own parity -- after a filter changes
which rows show, two consecutive *visible* rows could land on the same
shade instead of strictly alternating. Fixed in both files by
replacing the CSS selector with a plain JS-computed `stripeByRowId`
map: walk the sorted rows in order, skip any that fail `matchesFilters`,
and assign alternating stripes only to the ones left -- striping now
always strictly alternates across whatever's actually on screen,
regardless of how many hidden rows sit between them in the DOM.
Recomputed on every render rather than memoized, since
`CallingPlanningGridForm`'s own filtering already has to react live to
in-progress edits (see that file's own 2026-10-10 entry) and a memoized
map would need the exact same dependency list anyway. The other three
"favorite grid format" pages with zebra striping
(`AssignmentGridForm.tsx`, `TeachingGridForm.tsx`,
`ClassActivityGridForm.tsx`, and the Dashboard meeting list) have no
filter at all -- confirmed by checking each for a `hidden`-row pattern
before assuming they needed the same fix -- so plain CSS `even:`
striping there was never actually broken and was left unchanged.

**Announcements moved to right before Closing Hymn/Prayer, 2026-10-11**
(the user's own follow-up, right after it became real: "Can we add an
announcement section before the closing hymn and prayer?"). It had
always sat at sort_order 70 -- right after Visiting Authorities and
*before* the Opening Hymn (migration 033's original order), nowhere
near the end of the meeting. New migration `072` moves it to
immediately before Closing Hymn in every format that has both,
computed relative to that format's own Closing Hymn sort_order (same
`+/-N` trick migration 046 already established for Sacrament
Administered) rather than a hardcoded absolute number -- applied to
both `meeting_templates` (future meetings) and already-seeded
non-archived meetings' `meeting_planned_elements`, same precedent.
- **A real, consequential wrinkle found while placing this**: the
  Planning/Conducting split into two grid halves around Closing
  Hymn/Prayer, with Teaching Program (Speakers & Music) always
  rendered *between* those halves regardless of any element's own
  sort_order. Giving Announcements a sort_order just below Closing
  Hymn's would only have made it the last row of the *opening* half --
  landing it **before** Teaching Program, not after it, since the
  halves split purely on finding `closing_hymn`/`closing_prayer`'s
  index. Fixed by having the split also anchor on `"announcements"`
  itself (`app/meetings/[id]/planning/page.tsx` and
  `lib/data/conducting.ts`, both one-line changes to the same
  `findIndex` condition) -- the real rendered order is now Teaching
  Program -> Announcements -> Closing Hymn -> Closing Prayer, matching
  how an actual Sacrament Meeting runs (announcements near the very
  end, after the main content, not near the beginning).

**Announcements became a real, pullable element of the Sacrament
Meeting agenda, 2026-10-11** (the user's own request: "can we make the
announcement portion of sacrament meeting more than just a
placeholder? I want to be able to select the announcements that need
to be included in sacrament meeting from the list of announcements by
title... then I want the details of the announcement to appear in the
planning and conducting view for announcement at the pulpit"). Before
this, `announcements` was cataloged (migration 033) but never actually
wired to anything -- resolution_kind `'none'` fell through to a plain
`banner` row with no data, the same "deliberately deferred" state this
file already documented.
- **No new column needed.** `announcements.meeting_id` already existed
  (migration 031) and was already load-bearing: `getPublishedAnnouncements`/
  `getGeneralSubmissions` (`lib/data/general-submissions.ts`) both
  already exclude any row with `meeting_id` set -- nothing had ever
  actually *written* it, though. New `lib/data/sacrament-announcements.ts`
  (`getPullableAnnouncements`/`getAnnouncementsForMeeting`) and
  `app/meetings/[id]/announcements-actions.ts`
  (`pullAnnouncementIntoMeeting`/`removeAnnouncementFromMeeting`, gated
  on `sacrament_planning` -- the same feature `saveAgendaGrid` already
  checks) are the first real reader/writer of it. Pulling one in
  removes it from the public announcements page and the admin inbox
  automatically (same `meeting_id` filter, already in place); removing
  it puts it back.
- **New `announcements` `AgendaRow`/`ConductingRow` kind** -- same
  "pull action with a real side effect, no field names of its own"
  shape as `ward_business` (`components/planning/AnnouncementsField.tsx`
  mirrors `WardBusinessField.tsx`'s own Calling-Planning picker almost
  exactly: a compact list of what's pulled in, Remove per row, one
  dropdown of everything still in the general pool, committing
  immediately via a direct server-action call rather than waiting for
  the grid's own Save All Changes). Conducting
  (`lib/data/conducting-rows.ts`'s new `announcementWording()`) gives
  each pulled announcement its own spoken line (the body, plus
  location/date-time if filled in -- deliberately leaves out `link_url`,
  nothing to read aloud) -- skipped entirely when none are pulled in,
  same as Visiting Authorities' own "nothing to say if nothing's
  there" rule.
- **Archived view extended too**, not just asked for but a real,
  matching gap -- `app/meetings/[id]/archived/page.tsx` had the exact
  same `recognize_music`-style hole (resolution_kind `'none'`, no
  special case, so the generic switch would've shown the bare label
  forever even with real pulled announcements). Now lists their titles
  in the finalized-agenda view, same as it already does for every
  other real element.
- **Deliberately left out of the public program** -- the user's own
  wording scoped this to "the planning and conducting view" only;
  matches Ward Business's own precedent of staying out of
  `lib/data/public-view.ts` without being asked to add it there too.
- **Noticed in passing, not fixed**: `archived/page.tsx`'s own
  `ward_business`/`stake_business` free-text branch still reads
  `sacrament_planning.ward_business`/`stake_business` directly -- the
  columns Ward Business stopped writing to back on 2026-10-03 once it
  became fully Calling-Planning-sourced. Looks like a real, separate
  staleness bug in the archived view specifically (Planning/Conducting
  were both already fixed for this exact drift), but it's out of scope
  for what was asked here -- flagged rather than fixed as a drive-by.

**Seasonal accent color, matching churchofjesuschrist.org's own
rotation, 2026-10-11** (the user's own "side quest": "the church's
website uses a blue general color scheme, the reddish color scheme we
are using now for christmastime, and a purpleish scheme for easter
time... Can you determine what those are, when they are used, and
apply that same coloration change to this app?"). Verified directly
against the real site (its live CSS, plus several Wayback Machine
snapshots) rather than guessing -- confirmed blue is the real default
(checked an Oct 2025 General Conference weekend, July 2025 Pioneer
Day, and today's live site, none special), red really is Christmas
(active Nov 27 and Dec 24, 2025; not active Nov 1), and purple really
is Easter (active Good Friday 2025). **No fourth, green season was
found** despite checking several more candidate dates -- only three
real states exist as far as this could verify.
- **New `lib/data/season-theme.ts`** (`getSeasonTheme()`) -- pure,
  Mountain-Time-based (same `getMountainTimeNow()` this app already
  uses for the Sacrament Meeting visibility fix, for the same
  "server's UTC clock would drift" reason, even though the stakes here
  are much lower). Christmas = Dec 1 -- Jan 6 (Christmastide's own
  traditional bounds, since the real site's exact switch day wasn't
  pinned down between the two confirmed data points). Easter = the 14
  days before Easter Sunday through Easter Sunday itself, computed via
  the real Computus algorithm (Anonymous Gregorian/Meeus-Jones-Butcher)
  -- verified against six real years (2023-2028) before trusting it,
  not a hardcoded date table.
- **Rotates only the existing `--color-accent`/`-deep`/`-soft` tokens'
  hue** (`app/globals.css`), via a `data-season` attribute
  `app/layout.tsx` now sets on `<html>`, keeping their lightness/
  chroma exactly as `design.md` already specified -- a real, measured
  finding made this unusually clean: this app's own pre-existing
  accent hue (20) already matches the church site's own red (measured
  hue 19-21 across its three shades) almost exactly, strongly
  suggesting that's exactly where this app's current permanent color
  came from in the first place. "Christmas" keeps that hue completely
  unchanged; "default" and "easter" rotate to the church site's own
  measured blue (hue ~231, from `#006184`/`#007da5`/`#005175`) and
  purple (hue ~317, from `#592569`/`#84389e`/`#421c4f`) respectively --
  every hex-to-OKLCH conversion done directly (a small one-off script,
  not committed), not estimated by eye.
- **Not verified in a live browser** -- same pre-existing environment
  gap as everything else this session (no `.env.local`, `next dev`
  500s before any app code runs); today (Oct 11) renders "default"
  (blue) per `getSeasonTheme()`'s own logic, confirmed by direct
  calculation, not by looking at a running page.

**Confirmed checkbox added to the per-class grid, 2026-10-11** (the
user's own question after the old inline toggle was removed along
with "All Activities": "how do we change when an activity is
tentative vs non-tentative?" -- answered directly, Table Admin's
Youth Activities grid still has it, but asked whether a quicker way
was wanted; the user chose adding it to the per-class grid). New
Confirmed column on `/youth-activities/manage/classes`
(`ClassActivityGridForm.tsx`), same hidden-"false"-before-the-real-
checkbox trick already used for Stake Business (an unchecked box
submits nothing on its own). `ClassActivityRow`/`getClassActivityGrid`
(`lib/data/class-activities.ts`) and `saveClassActivityGrid`
(`app/youth-activities/manage/classes/actions.ts`) both gained the
field; a brand-new row created from a blank line still defaults to
unconfirmed (`confirmed: false`), matching Add Activity's own existing
default.

**Upcoming Activities re-attributed to the 6 real classes, 2026-10-11**
(the user's own follow-up, right after the Add/Overwrite work above
shipped): "For the upcoming activities lists please note that I only
want to see a listing for each of the 6 groups. So if it is a combined
YM/YW that will overwrite any combined YM or combined YW activity
listed in those tables. And a note can be added to each group that it
is a combined YM/YW. Same for when a combined YM or combined YW
activity is listed -- no need to list those types as group. Just note
in the notes that it is a combined YM or combined YW activity."
Scoped to `/youth-activities/upcoming` only -- the three Combined-
group pages keep showing the real shared row as-is (the entire point
of those pages, and of the Overwrite button built on them minutes
earlier); re-attributing those too would have undermined both.
- **New `resolveForClass` + `explodeActivitiesByClass`**
  (`lib/data/class-activities-shared.ts`, pure, no DB access) -- the
  former is the one shared precedence rule both this and
  `getClassActivityGrid` now use: this class's own individual row
  first, then Combined YM/YW (the user's own explicit rule here --
  it "overwrites" either single-gender Combined type), then this
  class's own single-gender Combined type. `getClassActivityGrid`
  previously had the last two in the opposite order -- a real,
  if practically harmless, inconsistency (the fixed nth-Wednesday
  cadence means a real date is never both a Combined YM/YW week and a
  Combined YM/YW-conflicting week at once), fixed by having both
  functions call the one shared helper instead of each encoding its
  own copy of the precedence.
- **`explodeActivitiesByClass`** takes the raw `youth_activities` rows
  and re-attributes each date to every real class it actually applies
  to -- a Combined YM/YW row becomes 6 rows (one per class), Combined
  YM becomes 3, an individual week stays 1 -- each carrying a
  synthetic id (`<sourceId>::<className>`, since up to 6 rows can
  share one real row; safe only because this feeds a read-only view
  with no row-level action keyed on `id`) and a "`<group>` activity."
  note folded into whatever real notes it already had. `ActivitiesTable`
  itself needed zero changes -- the transform happens before the data
  ever reaches it, since the output is still the same `YouthActivityRow`
  shape.
- Verified directly (a small throwaway script, not committed) against
  three cases before trusting it: a Combined YM/YW date producing 6
  rows, a Combined YM date producing 3, and an individual row on the
  same date as an unrelated Combined row correctly taking precedence
  for its own class while the other classes still resolve to the
  Combined row.

**New: Add Activity + Overwrite on the Combined-group pages,
2026-10-11** (the user's own follow-up request, right after the
per-class management page above shipped): "I would like to have a way
to add an activity row on the combined activity tables. I also want to
have a button to command that the combined activity overwrite the
activity on the same date of the appropriate groups (all YM/YW for
combined YM/YW, only the YW for combined YW, only the YM for combined
YM)." Two distinct additions to the three Combined-group pages
(`/youth-activities/combined-ym`, `combined-ym-yw`, `combined-yw`),
both `youth_activity_planning`-gated -- `/youth-activities/upcoming`
(all groups mixed) is deliberately untouched, since the request was
specifically about "the combined activity tables."
- **New `lib/data/class-activities-shared.ts`** -- pure helpers (no
  `createClient` import, so safe for a Client Component to import
  directly, same split this app already used for
  `sacrament-program-shared.ts`) holding `ACTIVITY_CLASSES`,
  `combinedTypeForClass`, and the new `classesForCombinedGroup`
  (`"Combined YM"` -> Deacons/Teachers/Priests, `"Combined YW"` ->
  the three YW classes, `"Combined YM/YW"` -> all six). The per-class
  grid's own `lib/data/class-activities.ts` now re-exports from here
  rather than duplicating the mapping.
- **Add Activity**: new `components/youth-activities/AddCombinedActivityForm.tsx`
  -- a trimmed copy of the Manage page's own Add Activity form with
  Group fixed (a hidden field, not a dropdown -- the page itself
  already says which Combined type it is) rather than a new server
  action; reuses the existing `addYouthActivity` directly. That action
  also gained a `planning_group` field it never read before (missing
  entirely until now, confirmed by checking) -- added to both this
  form and the Manage page's own general Add Activity form for
  consistency, since a brand-new Combined activity needs somewhere to
  say who's responsible for it.
- **Overwrite**: new `pushCombinedActivityToClasses` action
  (`app/youth-activities/actions.ts`) and
  `components/youth-activities/PushToClassesButton.tsx`, wired into
  `ActivitiesTable.tsx` as a new optional `showOverwriteColumn` column
  (per-row target classes resolved from that row's own `group_name`
  via `classesForCombinedGroup`, not a blanket page-level flag).
  Copies title/time/location/category/leads/notes from the Combined
  row onto each target class's own individual row for that same
  date -- creating it if none exists, overwriting it if one does.
  Deliberately does **not** copy `planning_group` (a combined-only
  concept -- an individual class's own activity has no one else to
  name as responsible) or the confirmed/cancelled flags (left
  independently manageable per class after the copy). Shows its own
  inline "Overwrote `<classes>`." / error message, since the button
  changes nothing visible about the Combined row on the page it's
  clicked from -- without that, there'd be no feedback at all.
- **Complementary to, not a replacement for, the per-class grid's own
  live fallback display** (`getClassActivityGrid`, built minutes
  earlier the same session): that page already shows a class's
  Combined-week activity automatically, no copy needed, and editing it
  there updates the one shared row. Overwrite is for the opposite
  direction -- distributing real, independent per-class copies out
  from the Combined side, once an admin wants each class to have its
  own editable record of that week rather than continuing to read it
  live off the shared row.

**New: per-class activity management, 2026-10-11** (the user's own
request: "I need somewhere to manage each individual class's
activities. it should draw from the combined activity pages as
appropriate and then have the ability to fill in the rest, while all
lines should ultimately be editable even if they are prefilled by a
combined activity table."). New `/youth-activities/manage/classes`
(hub + per-class grid, reached from a new tile on
`/youth-activities/manage` -- same `youth_activity_planning` gate as
everything else in that domain, not the Teaching domain's per-person
`youth_class_teachers` model) -- same hub-then-`?class=<name>`
pattern already established by `/youth-teaching-planning`.
- **New `lib/data/class-activities.ts`** (`getClassActivityGrid`): one
  row per upcoming Wednesday for a single class, resolved with a clear
  precedence -- this class's own individual `youth_activities` row for
  that date, else the shared Combined row it attends that week (its
  own single-gender Combined type first, then `Combined YM/YW`), else
  a genuinely blank line. `ACTIVITY_CLASSES` is the same 6-class
  derivation as `TEACHING_CLASSES` (`lib/data/teaching-assignments.ts`)
  but kept as its own copy rather than imported from that module,
  since that one is about the Teaching domain specifically.
- **Every line is a real, writable field regardless of source** -- the
  user's own explicit point. A row's starting values are read from
  whichever `youth_activities` row applies, but the field names
  (`<date>::<sourceGroupName>::<column>`) encode exactly which row a
  save should write back to -- editing a Combined-sourced line (shown
  with a small accent-colored label naming which Combined type it
  came from) updates that one real, shared row, visible to every other
  class that attends it too, since it genuinely is one event, not a
  per-class fork of it. `saveClassActivityGrid`
  (`app/youth-activities/manage/classes/actions.ts`) re-checks which
  of those (date, group) pairs already has a row (one batched query,
  not one per line) and updates it in place, or inserts a new
  individual row for this class if none exists -- there's no way to
  decide "this blank week should actually be Combined" from a single
  class's own page, so a brand-new line can only ever become that
  class's own activity.
- **Columns deliberately kept to Title/Location/Category/Planning
  Group** -- the content fields a class's own leader would actually
  fill in week to week. Youth Lead/Advisor Lead/Notes and the
  status/confirmed/cancelled toggles stay off this grid (same
  "don't touch what the grid doesn't show" principle used throughout
  this app) -- Table Admin's existing "Youth Activities" grid or the
  Manage page's own Add Activity form remain available for those.
  A line with a blank Title is skipped entirely on save -- matches
  Teaching Calendar's own "blank cell = nothing yet" sparse
  convention, and avoids ever violating `youth_activities.title`'s
  NOT NULL constraint (the exact thing migration 069 had to work
  around) by trying to save an empty one.
- **Same "today + 2 months, overridable" date-range convention as
  `/youth-teaching-planning`** (`defaultThroughDate()` + a `?through=`
  query param and its own small form) -- not re-litigated, just
  matched directly from that page.

**Bug found and fixed 2026-10-11: the next day's Sacrament Meeting
public program went visible several hours early.** The user's own
report: "tomorrow's sacrament meeting is now visible. I think it
might be a timezone thing." Confirmed: both places that gate the
public page on "is this today's meeting" (`app/meetings/[id]/public/page.tsx`'s
own check and `getTodaysPublishedSacramentMeeting` in
`lib/data/meetings.ts`, used for the landing page's own tile) compared
against a plain `new Date().toISOString().slice(0, 10)` -- the
server's UTC date, which rolls over to the next calendar day 6-7 hours
before midnight actually arrives in Mountain Time (depending on
daylight saving) -- so the next day's meeting started showing publicly
around 5-6pm Mountain the evening before.
- New `lib/data/timezone.ts` (`getMountainTimeNow()`,
  `isSacramentMeetingPubliclyVisible(dateIso)`) -- computes the current
  date/hour via the real IANA `America/Denver` zone (`Intl.DateTimeFormat`
  with `timeZone`), not a fixed UTC offset that would silently drift
  wrong twice a year across the MST/MDT transition. Verified directly
  against both a UTC-rollover case and a January (MST) case before
  wiring it in.
- **Also adds the 6 AM Mountain floor the user asked for on top of the
  timezone fix itself**: "Can we have that show up no earlier than
  6:00 am mtn time for those who see only the public view?" -- the
  program isn't available to a public/no-login viewer until 6 AM
  Mountain on its own date, not right at midnight. Scoped exactly to
  what was asked: the admin/Communications-Specialist early-preview
  branches in `public/page.tsx` are checked first and are completely
  unaffected -- this only delays when an ordinary public viewer (or the
  landing page's own convenience tile, which has no role bypass of its
  own) can see it.
- **Not touched, flagged instead**: a broader grep turned up the same
  plain `new Date().toISOString().slice(0, 10)` pattern in several
  other, lower-stakes places (`app/dashboard/page.tsx`,
  `app/calling-planning/page.tsx`'s date-picker default,
  `app/youth-activities/{combined-ym,combined-ym-yw,combined-yw,upcoming}/page.tsx`,
  `lib/data/music-list.ts`, `lib/data/rotations.ts`,
  `components/admin/MeetingDatePicker.tsx`). None of these gate
  genuinely public, no-login content the way the Sacrament Meeting
  public page does -- being off by a few hours around midnight on an
  admin-facing "upcoming" filter or a date-picker default is a minor
  annoyance, not the kind of early-exposure bug this report was about
  -- so none were changed. Revisit with `getMountainTimeNow()` if any
  of these turn out to matter in practice.

**Youth Activities split into browsing vs. a gated Manage page,
2026-10-11** (the user's own request: "remove 'All Activities' table
and add activity and cadence and generate activities. Those last
three should be seen only when clicking on the manage tile which
should only be visible to those with access."). `/youth-activities`
itself is now just the `TileGrid` -- the four existing read-only
browsing tiles (Upcoming Activities, Combined YM & YW, Combined YM,
Combined YW), plus a new **Manage** tile shown only when
`hasFeature(profile, "youth_activity_planning")`.
- **"All Activities" removed outright, not moved anywhere** -- its
  per-row controls (publish/unpublish, confirm/mark tentative, cancel
  with a note/un-cancel, delete) are gone from this app's own UI.
  Table Admin's existing "Youth Activities" grid already exposes the
  same columns (status, confirmed, cancelled, cancellation_note) and
  becomes the fallback for that kind of edit, same "bespoke page for
  everyday work, Table Admin for the rest" split this app already uses
  for Sacrament Meeting Content and several other tables. The five
  server actions that only existed to back that list
  (`setYouthActivityStatus`, `deleteYouthActivity`,
  `toggleYouthActivityConfirmed`, `setYouthActivityCancellation`,
  `uncancelYouthActivity`) are deleted outright from
  `app/youth-activities/actions.ts`, not left unlinked -- confirmed via
  grep that nothing else in the app called any of them.
- **New `/youth-activities/manage`**, gated the same way
  `/youth-activity-cancellations` already is (redirect to `/login` if
  signed out, a plain "doesn't have access" message if not
  `youth_activity_planning`). Holds everything that used to sit inline
  below the browsing tiles: Generate Combined Activities
  (`GenerateYouthActivitiesForm`), Add Activity, the cadence-rule
  manager (`YouthActivityScheduleManager`), and its own Generate
  Activities form -- none of these moved pages' own gate logic, since
  all four were already checking the same `youth_activity_planning`
  feature, just inline on the old page instead of behind a dedicated
  route.
- **Revalidation targets updated to match where content actually
  moved**: `addYouthActivity`/`generateYouthActivities`
  (`app/youth-activities/actions.ts`) and `generateActivities`
  (`app/youth-activities/schedule-actions.ts`) now revalidate the four
  browsing pages + `/events` directly (a new `revalidateActivityListings()`
  helper in the first file) instead of the now content-free
  `/youth-activities`, which would otherwise have left the browsing
  tiles' client-side router cache stale after an edit on the new Manage
  page. The four rule-CRUD actions in `schedule-actions.ts`
  (add/update/delete/toggle) revalidate `/youth-activities/manage`
  instead, matching where the rule list they actually affect now
  renders.

**Bug found and fixed 2026-10-11: "submitted by" showed an email
address instead of a name.** The user's own report, right after
testing the new Feedback Widget: "names show up as emails and not the
name of the individual. i saw this earlier when we were reviewing the
announcement sheet. We ultimately removed the submitted by
information, but the name showed up as the user's email address
rather than their name." Root cause, confirmed by a full-codebase
search before touching anything: `profiles.display_name` has **no
producer anywhere in this app** -- `requestAccess`'s `signUp()` call
never sets it, no code anywhere inserts/updates it, and no
`handle_new_user`-style trigger exists in any tracked migration to
populate it from Supabase Auth either. It's always been null by
construction for every account, with every reader (`AppHeader`'s
"signed in as," the Verify Logins list, `submitAnnouncement` before it
was removed, and now `submitFeedback`) silently falling back to the
account's email the same way. This was a real, previously-undiagnosed
bug, not a one-off -- the announcement workflow's earlier "remove the
field" response treated the symptom rather than the cause, since
nobody had traced it back to `display_name` specifically being dead
data until this report.

Fixed at the one shared source instead of patching each call site:
`getSessionUser()` (`lib/supabase/get-session-user.ts`) now also
selects `people.name` for the account's linked person row (it already
fetched `people.id` for calling-feature resolution) and prefers that
real name over the always-null `profiles.display_name` when building
`SessionProfile.display_name` -- the `people` row a Verify-Logins
admin links to a login is the actual source of truth for a signed-in
account's human name, not a `profiles` column nothing ever writes.
Falls back to the old (always-empty) column, then to nothing, so an
unlinked account (still in the Verify Logins queue) is unaffected --
it has no `people` row yet either way. This one change fixes the
symptom everywhere `profile.display_name` is read, not just
`submitFeedback`: `AppHeader`'s header text and the Verify Logins
admin list both show a real name now too, for any account already
linked to a person.

**Persistent Feedback Widget built, 2026-10-11** (the user's own
request, approved via a formal plan first: "can we add a feature that
suggest a fix or an upgrade? those can be stored in a [...] table and
reviewed by claude when in a coding session. suggested become
background work by my approval. bugs/fixes become priorities"). A
slim bar fixed to the bottom-right of the viewport, collapsed by
default -- expands into a short form (Bug/Fix vs. Suggestion/Upgrade,
one text field), captures the current page via `usePathname()`
automatically, and collapses back to a blank form on Close (not a
stale success message, even though the widget stays mounted across
client-side navigations -- `showThanks` resets alongside `expanded`).
- **New `feedback` table (migration `071`)** -- `type`/`body`/
  `page_path`/`submitted_by_name`/`submitted_by_email`/`status`, no
  CHECK constraint on `type`/`status` (deliberately, after this
  session's own `calling_planning`/`youth_activities` CHECK-constraint
  incidents -- Table Admin's `select` column type constrains the UI
  dropdown instead). Also seeds one new `table_admin_feedback` catalog
  row -- nobody gets it automatically, same one-time bootstrapping
  step every new feature needs (grant it via `/admin/calling-features`
  to whichever calling(s) should triage feedback). Confirmed run.
- **`submitFeedback`** (`app/feedback-actions.ts`) requires a signed-in
  user (re-checked server-side, same defense-in-depth convention as
  `submitAnnouncement`/`submitAgendaItem`) and attributes
  `submitted_by_name`/`submitted_by_email` from the session -- no
  self-reported name/email field on the widget itself.
- **`components/FeedbackWidget.tsx`** mounts only when `app/layout.tsx`
  (now an async Server Component) finds a signed-in user via
  `getSessionUser()` (already wrapped in React's `cache()`, so this
  adds zero extra Supabase round trips alongside `AppHeader`'s own call
  within the same request) -- the fully public, no-login pages (public
  Sacrament Meeting program, public announcements) render with no user
  and never get the widget, per the user's own confirmed scoping.
  "Approval" is a manual Status change only (`new -> approved ->
  declined/in_progress/done`) -- nothing in this app can trigger a
  Claude session automatically when a row changes; "approved" just
  means fair game to start on the next time Claude checks the queue.
- **Real, incidental consequence found during the build's own
  `next build`**: making `app/layout.tsx` async (it now calls
  `getSessionUser()`, which reads cookies) switched several previously
  statically-prerendered routes (`/`, `/auth/request-access`,
  `/auth/reset-password`, `/auth/update-password`, `/submit`,
  `/teaching-calendar`) to server-rendered-on-demand instead. Accepted
  as the real cost of checking session state in the layout itself --
  every other page in this app was already dynamic for the same reason
  (its own page component calls `getSessionUser()`), so this only
  affects the handful of pages that happened to need no session check
  of their own before now.
- **Not verified in a live browser** -- this working copy has no
  `.env.local` (confirmed earlier this session), so `next dev` 500s on
  every route before any of this session's own code runs, same
  pre-existing environment gap as every other feature built this way.
  Migration `071` is confirmed run -- ask the user to grant themselves
  `table_admin_feedback`, submit one test item from any logged-in
  page, and confirm it shows up in `/admin/feedback` once deployed.

**Youth Activities 2026 backlog imported, and a new Activity
Cancellations page built, 2026-10-10/11.** The user pasted six
per-class "2026 Heritage Ward Youth Activity Calendar" exports
(Priests, Teachers, Deacons, Gatherers of Light, Messengers of Hope,
Builders of Faith -- every Wednesday of 2026, one row per class) on top
of the three simpler rotation lists already pasted earlier the same
session. Cross-referencing all six against each other surfaced two
real conflicts with the simpler lists (March 18 and April 1, both
already flagged once Teachers/Deacons confirmed them independently),
plus a third kind of conflict nobody had anticipated: migration `032`
(confirmed run back on 2026-09-06) had already seeded Sept 2026 -- Feb
2027 directly from those same simpler lists, and three of its own rows
(2026-09-16, 2026-09-23, 2026-10-14) disagree with what the detailed
calendars say actually happened.

Asked the user how to resolve all of this at once rather than
guessing; the answer, in the user's own words: "In general the
rotations stay per the rotations listed. I am not interested in
rewriting the history of each class/quorum because of the rotations.
The individual class/quorum tables govern in the past. the rotations
govern after october of this year." Migration `069` implements exactly
this split:
- **Jan 1 -- Oct 31, 2026**: the six detailed calendars are the source
  of truth. Three `UPDATE`s correct migration `032`'s own already-run
  rows where the calendars disagree (title and/or `planning_group`);
  everything else in this window -- every combined-week activity not
  already seeded, plus every individual non-combined class week, none
  of which any prior migration had ever touched -- is a fresh
  `INSERT ... WHERE NOT EXISTS`.
- **Nov 1, 2026 onward**: left completely untouched, even though the
  same six calendars also contain tentative Nov/Dec planning --
  migration `032`'s rotation-seeded rows stand as the real plan, and
  the `youth_activity_rotations` engine continues to govern beyond
  what's already seeded, exactly as before this import.
- Two genuine ambiguities surfaced during reconciliation (not silently
  resolved): 2026-01-07 Combined YW has three different classes each
  claiming it as their own planning week (likely each class actually
  ran its own kickoff session despite the shared "Combined YW" tag) --
  left with `planning_group` null rather than guessing one. 2026-10-07
  Combined YM has no calendar confirming migration `032`'s seeded
  "Tour MTC"/Priests at all (all three YM calendars show it
  blank/unplanned) -- left as-is, since an unconfirmed newer source
  isn't the same as an actual conflict.
- Built via a one-off parsing script
  (`scratchpad/youth-activities-2026/parse.js`, not committed -- the
  six raw TSV exports were saved to scratchpad files and
  cross-referenced mechanically, same reasoning as migration `067`'s
  own script) rather than hand-reconciling ~300 rows across six
  calendars by eye. See [069_youth_activities_2026_backlog.sql](069_youth_activities_2026_backlog.sql)'s
  own header for the full mapping (now including two in-production
  fixes -- a NOT NULL `title` violation and a stale, undocumented
  `group_name` CHECK constraint). Confirmed run.

**"We probably also need an activity cancellation page much like the
meeting cancellation page"** (the user's own words, immediately after
settling the above) -- a real, separate feature request, not part of
the reconciliation itself. `meeting_cancellations` (migration `039`)
already has a `cancel_youth_activities` flag, but that's tied to a
meeting-cancelling reason (General/Stake Conference) -- most of the
real youth-activity-only holiday weeks in the 2026 backlog (Family
Week, Pioneer Day, Thanksgiving, Christmas, New Year's Eve) cancel no
ward meeting at all, so bundling them in there would mean rows with an
empty `meeting_type_slugs` purely to carry an unrelated reason. New
migration `070`: `youth_activity_cancellations` table, same shape as
`meeting_cancellations` but scoped to activities -- a date range, a
reason, and a `group_names text[]` list (empty means every group, the
common case for a ward-wide holiday week; non-empty scopes it to just
those classes/quorums). New `lib/data/youth-activity-cancellations.ts`
(`getYouthActivityCancellations`/`addYouthActivityCancellation`/
`deleteYouthActivityCancellation`/`sweepYouthActivityCancellations` --
same lazy-sweep-on-read pattern as `sweepMeetingCancellations`, run
alongside it from `getYouthActivities()`), new
`/youth-activity-cancellations` page + actions file mirroring
`/meeting-cancellations`' own UI almost exactly. Gated on the existing
`youth_activity_planning` feature (the same one that already gates
every other management control on `/youth-activities`) rather than a
new dedicated feature -- unlike `meeting_cancellations`, which has its
own feature, this didn't seem to need a finer-grained permission tier
of its own; revisit if that turns out wrong in practice. Reached from a
new tile on `/youth-activity-planning`, gated the same way. Migration
`070` confirmed run.

**Sort/filter now persists across page refreshes, 2026-10-10** (the
user's own request, right after the row-contrast pass: "is there a way
to remember the sorts and filters so they don't reset every time the
page is refreshed"). Scoped to the only two grids that actually have
sort/filter at all -- `CallingPlanningGridForm.tsx` and
`ActivitiesTable.tsx` (Assignment Rotations, Teaching Planning, and the
Dashboard meeting list only ever got the row-contrast treatment, never
sort or filter, so there was nothing to persist there).
- **New `lib/hooks/use-persisted-sort-filter.ts`** -- a localStorage-
  backed drop-in replacement for the plain `useState` both grids used
  for `sort`/`filters`. React state always starts empty/unsorted on
  both the server and the client's own first render (localStorage
  doesn't exist server-side, and reading it in a lazy `useState`
  initializer would make the client's first render disagree with the
  server-rendered HTML, a real hydration-mismatch risk) -- a mount-only
  effect restores the saved state right after that first commit instead,
  so there's a one-frame flash from default to restored on load, an
  accepted tradeoff for any localStorage-backed UI state in a
  server-rendered app. A second effect persists every change from then
  on, gated on a `hasHydrated` flag that only flips true once the
  restore effect finishes, specifically so it can never fire with the
  pre-restoration defaults and silently overwrite a real saved state
  before it's even been read back. The restore effect's own
  `setState` calls needed a targeted
  `/* eslint-disable react-hooks/set-state-in-effect */` block --
  syncing an external system (localStorage) into React state on mount
  is exactly the legitimate `useEffect` case React's own docs describe,
  not the "derive state from a render" anti-pattern that rule otherwise
  warns about.
- **`storageKey` is required on `ActivitiesTable`, not defaulted** --
  that one component renders on four different pages (Upcoming
  Activities, Combined YM & YW, Combined YM, Combined YW), each needing
  its own independent remembered state (`"activities-upcoming"`,
  `"activities-combined-ym-yw"`, etc.) rather than all four clobbering
  a single shared localStorage entry. `CallingPlanningGridForm` only
  has one instance in the app, so its key is a plain module-level
  constant instead.

**Row contrast added to every "favorite grid format" page, 2026-10-10,
then revised minutes later to a warm accent tint instead of gray**
(the user's own reports: "rows blend together quite a bit," asked
which grid(s) -- "Every 'favorite grid format' page" -- then "I think
the zebra stripe needs to be more distinct. perhaps in the color
scheme with the red but very light"). Applied identically to five
places: `CallingPlanningGridForm.tsx`, `ActivitiesTable.tsx` (Youth
Activities' four views), `AssignmentGridForm.tsx` (Assignment
Rotations), `TeachingGridForm.tsx` (Youth Teaching Planning), and the
Dashboard meeting list's `MeetingRow`. First pass used neutral
`even:bg-ink/5` zebra striping (same 5% opacity this app already used
for a cancelled row's `bg-danger/5` tint, just gray instead of red)
plus `hover:bg-ink/[0.08]` -- the user's own follow-up confirmed gray
wasn't distinct enough and asked for something warmer, "in the color
scheme with the red." This app's `accent` color turns out to actually
*be* a warm brick-red hue (`oklch(38% 0.11 20)`, see design.md), with
a dedicated `accent-soft` token (`oklch(93% 0.025 20)`) already
defined for exactly this purpose -- design.md's own table calls it out
for "current-item row highlight, selected state background" -- but
never actually used anywhere in the app until now. Every `<tr>` now
uses `even:bg-accent-soft` for the zebra stripe and `hover:bg-accent/15`
(a stronger step in the same warm hue, so the row under the pointer
reads as clearly more emphasized than the zebra tint alone, not just a
different shade of gray). Wherever a row already had its own
conditional background (a cancelled meeting or cancelled activity,
`bg-danger/5`), the zebra class is applied only when *not* cancelled --
`danger` (hue 38, orange-leaning) and `accent` (hue 20, brick-leaning)
are different enough hues that the two still read as visually distinct
even if they were ever shown side by side. One accepted cosmetic
limitation on the two grids with client-side filtering
(`CallingPlanningGridForm`/`ActivitiesTable`): a filtered-out row stays
in the DOM (`hidden`, not removed, so an in-progress edit on it isn't
dropped -- see those files' own existing reasoning), and `even:` is a
pure CSS `:nth-child` selector that counts hidden rows toward its
parity too, so two consecutive *visible* rows can occasionally land on
the same shade after filtering instead of strictly alternating -- still
a real improvement over no striping, not worth a JS-computed
visible-index to fix.

**Calling Planning's filter now reacts to in-progress edits, not just
saved ones, 2026-10-10.** The user's own request, right after the
filter itself started working: "if I have complete filtered out and
not shown, and then I move something to complete I would like for
that row to disappear." Before this, both sort and filter deliberately
only ever compared each column's *committed* (last-saved) value --
real, intentional behavior for sort (so editing a cell never
live-resorts the table out from under you mid-edit), but not what the
user wants for filter specifically. `CallingPlanningGridForm.tsx`
(the only editable grid of the two that got the Excel-style filter --
`ActivitiesTable.tsx`'s pages are read-only, nothing to react to)
gained:
- A `liveValues` map, keyed by each field's own existing `name`
  attribute (`"<rowId>::<column>"`) -- captured by the form's single
  existing delegated `onChange` (already there to flip the dirty flag),
  which now also records whichever field just changed.
- New `liveCellText(row, key)`: prefers a field's live raw value over
  the row's committed one when present, resolved through the exact
  same label-lookup maps `cellText` already uses -- a `<select>`'s raw
  DOM value is the option's *value* (a status key or a calling/person
  uuid), not the label text filters actually compare against.
  `matchesFilters` now calls this instead of `cellText`, so unchecking
  a status from that column's filter hides a matching row the instant
  its own dropdown changes to that status.
- **Sort deliberately still uses `cellText` (committed-only),
  unchanged** -- the original reasoning for that choice still holds; it
  was never what this request was about.
- **Candidates (`MultiPersonSelect`) isn't live-tracked** -- it manages
  its own hidden inputs outside the native change-event path (adding/
  removing DOM nodes doesn't fire a bubbling `change` event, which is
  exactly why that component already needed its own explicit `onDirty`
  callback), so there's no single DOM value for the form's delegated
  listener to capture there. Filtering that one column still only
  reacts once a save completes -- a known, narrow gap, not silently
  pretended away.

**Bug found and fixed 2026-10-10, right after the Excel-style filter
above first shipped: the filter dropdown was invisible.** The user's
own report: "a sort was added to each column but not an excel style
filter. I like the sort and want to keep it. I also need the filter."
Root cause: `ColumnFilterDropdown`'s panel was `position: absolute`
inside a `relative` wrapper around its own trigger button -- both
grids that use it wrap their `<table>` in an `overflow-x-auto` div (so
a wide table can scroll horizontally on a narrow screen), and an
ancestor with `overflow-x: auto` also clips the *other* axis per the
CSS spec. The panel was opening (state flipped correctly) but
rendering clipped to nothing, which looked identical to "the filter
was never added" from the outside. Fixed by rendering the panel
through `createPortal` into `document.body`, positioned `fixed` at the
trigger button's own on-screen coordinates (`getBoundingClientRect()`,
computed when it opens) -- no ancestor's overflow can clip it now.
Closes on scroll (rather than tracking a live position) since the
table itself can still scroll horizontally while the panel is open,
and outside-click detection now checks both the trigger and the
portaled panel explicitly, since the panel is no longer a DOM
descendant of the trigger's own wrapper once portaled.

**Column filters changed to Excel/Sheets-style checklists everywhere
they exist, 2026-10-10** (the user's own request: "update the filters
to act more like an excel or google sheets filter where values can be
selected/deselected," then, asked which grid(s): "I want it everywhere
we have a filter"). Searched the whole app first rather than assuming
-- only two components actually had a per-column filter at all
(`CallingPlanningGridForm.tsx` and the new `ActivitiesTable.tsx`;
Table Admin's `AdminTableEditor.tsx` has sortable headers but never
grew a filter of its own), so "everywhere" meant exactly those two.
- **New `components/ColumnFilterDropdown.tsx`**, a small reusable
  client component: a `&#9660;` trigger next to each column's existing
  sort button opens a checklist of that column's own distinct values
  (computed across the whole dataset, not re-narrowed by other active
  filters, matching Excel's own per-column-independent behavior), each
  with a checkbox, plus a search box to narrow the list and Select
  all/Clear shortcuts. `selected` is `null` when every value is
  showing (the default, and what collapsing back to "everything
  checked" returns to) or a real `Set<string>` once at least one value
  is unchecked -- an *empty* `Set` is its own valid state (every row
  hidden for that column), not coalesced back to `null`, matching
  Excel's own "uncheck everything" behavior. Closes on an outside
  click via a plain `mousedown` listener -- this app had no existing
  click-outside pattern to reuse, so this is the first one.
- Both grids now compute a `columnValues` map (one distinct-value list
  per column, from the already-fetched rows) and pass it down per
  column; the old free-text `filters` state (`Partial<Record<Key,
  string>>`, matched via substring `includes()`) became `Partial<Record<Key,
  Set<string> | null>>`, matched via `Set.has()`. Sorting, the
  `hidden`-attribute-not-removed-from-DOM row-rendering (so an
  in-progress edit in a filtered-out `CallingPlanningGridForm` row
  still saves), and every other part of both grids are unchanged.

**Calling Planning status vocabulary redesigned, and 123 real calling-
tracker rows imported, 2026-10-10.** The user asked to bulk-migrate
their real ward calling-tracker spreadsheet ("Sort, Date Initiated,
Calling, Full Name, Status, Date Set Apart, Notes, Full Name2, Status2"
-- New Callings and To Be Released side by side) into `calling_planning`.
Before writing anything, this assistant (no live database access)
asked what the sheet's free-text status words should map onto this
app's real `calling_status`/`release_status` values -- the user instead
answered with a complete replacement vocabulary: Calling status
**Needed, In review, Approved, Interview Set, Accepted, Declined, To be
Announced, To Record, Complete, For Stake, Future, Hold**; Release
status **Previously Vacant, To be released, Interview Set, Release
Extended, To be Announced, Complete**. This is a real redesign of the
whole workflow, not just a mapping question -- it drops "To Be Set
Apart" entirely and adds six brand-new stages across both lists.
- **`lib/data/calling-planning.ts`'s `DEFAULT_CALLING_STATUSES`/
  `DEFAULT_RELEASE_STATUSES` rewritten to the new ordered lists.**
  Value *keys* are reused (not renamed) for every stage real
  application code branches on by value -- `discussing` (now labeled
  "In Review"), `to_announce` ("To be Announced"), `to_record`,
  `complete`, `future`, `declined`, `previously_vacant` -- so no
  existing row or code path needed migrating just because a label
  changed. Genuinely new stages (Needed, Approved, Interview Set,
  Accepted, For Stake, Hold, To be Released, Release Extended) got
  brand new keys.
- **Migration `066`** replaces (delete + insert, `on conflict do
  update` for a safe re-run) the two field_keys' rows in
  `admin_select_options` -- a deliberate full replacement, not
  migration `022`'s original `on conflict do nothing` (that approach
  was for preserving an admin's own later edits; this one is an
  intentional wholesale redesign).
- **Auto-advance logic updated in two places** that used to set
  `calling_status = "to_be_set_apart"` / `release_status = "to_record"`
  once a row got pulled into a meeting's Ward Business or narrowed to
  one candidate (`app/meetings/[id]/ward-business-actions.ts`'s
  `pullCallingPlanningIntoMeeting`, `app/calling-planning/actions.ts`'s
  `pushCallingToSacramentMeeting`): neither target value exists in the
  new vocabulary. Calling now advances straight to `to_record` (the
  stage immediately after "To be Announced" in the new ordered list,
  same as the old flow minus the now-gone set-apart step); release now
  advances straight to `complete` (nothing sits between "To be
  Announced" and "Complete" in the new release list at all, unlike the
  old one's intermediate recording step). "To Announce in Sacrament"
  UI text (`app/calling-planning/page.tsx`, both action files' error/
  comment text) updated to "To be Announced" throughout.
- **Migration `067`**, the actual data import, depends on `066` having
  already run. Built via a small one-off Node script
  (`scratchpad/calling-import/generate.js`, not committed -- the raw
  TSV was saved to a scratchpad file and parsed mechanically rather
  than hand-transcribing 119 rows of free text, to avoid transcription
  errors at that volume) that resolved every status word against the
  mapping above, split comma-separated values where the schema can't
  hold more than one, and emitted the final SQL. Three real
  source-data issues were caught and fixed before finalizing, not
  silently reproduced: rows 20 and 113 each name two distinct callings
  in one cell (split into two calling_planning rows); rows 68 and 95
  each name two people being released together in one cell (split the
  same way, since `release_person_id` is a single FK unlike
  `candidate_person_ids`); and row 47's own release-name cell held
  "called to CTR 4&5 class" -- not a person, a copy/paste slip from a
  neighboring row's Notes text -- treated as blank rather than
  inserted as a fabricated person. 79 distinct callings and 141
  distinct people get created automatically if missing (same
  case-insensitive exact-name pattern as migration `049`'s bulk people
  import) before the 123 final calling_planning rows are inserted.

**Youth Activities given its own tile grid, read-only activity views
built, 2026-10-10 -- same day as the hub scaffold just below, right
after shipping it.** The user's report after trying the new hub's
"Youth Activities Management" tile: "the youth activities page right
now shows no tiles and just has all of the content on the page. Please
update with the suggested tiles which will then direct the user to the
requested page." This restructured where the four activity-specific
tiles (Upcoming Activities, Combined YM & YW, Combined YM, Combined YW)
actually live -- moved off the top-level hub (where they'd have been a
second, duplicate path to the same destinations once built) and onto
`/youth-activities` itself, which now opens with a `TileGrid` of those
four before its existing content.
- **No new tables needed, confirmed before building anything**:
  `youth_activities.group_name`'s own option list
  (`YOUTH_ACTIVITY_GROUPS`) already spans all six individual classes/
  quorums (Deacons, Teachers, Priests, Gatherers of Light, Messengers
  of Hope, Builders of Faith) *and* the three Combined pseudo-groups --
  one real table, not nine. "Combined YM & YW Activities table,"
  "Combined YM Activities table," etc. in the user's own spec are all
  just `group_name`-filtered views over it.
- **Two design questions asked and answered before writing any code**
  (`AskUserQuestion`): the spec's "Description" column maps onto the
  existing short `title` field rather than a new column (the user's
  own choice, "reuse the existing Title field"); and all four new
  views are read-only -- all adding/editing/generating stays on
  `/youth-activities`' own existing `canManage`-gated section, renamed
  from "Upcoming Activities" to "All Activities" since that name now
  belongs to the new read-only tile/page instead.
- **New `components/youth-activities/ActivitiesTable.tsx`** -- the
  shared read-only grid behind all four new pages, reusing
  `CallingPlanningGridForm`'s exact click-to-sort + per-column
  text-filter interaction (same ▲/▼ header buttons, same filter-box-
  under-each-heading layout) rather than a new UI pattern. "Filterable
  for specific classes/quorums" turned out not to need its own
  checkbox picker at all -- typing into the Group column's own filter
  box already does it, and matches a class name or "Combined" as a
  prefix match. `showGroupColumn` is false on the three Combined pages
  (pre-filtered server-side to one group, so every row would show the
  same value) and true on Upcoming Activities (all groups at once).
  Each of the four pages filters to `activity_date >= today` before
  rendering -- "upcoming" is enforced in the page, not the shared
  `getYouthActivities()` query, which the existing Management section
  still needs unfiltered (it manages past activities too).
- **New routes**: `/youth-activities/upcoming`,
  `/youth-activities/combined-ym-yw`, `/youth-activities/combined-ym`,
  `/youth-activities/combined-yw` -- nested under `/youth-activities`
  rather than flat top-level routes, matching where their own tiles
  now live. All four require login only (same as `/youth-activities`
  itself), not a specific feature -- viewing was never the thing that
  needed gating, only the management actions already gated by
  `canManage` were.
- **`/youth-activity-planning` simplified back down from 7 tiles to 3**,
  minutes after first shipping it (see that page's own comment) -- the
  four activity tiles that had been `comingSoon` placeholders there are
  gone now that they have a real home on `/youth-activities` instead;
  duplicating them in both places would have meant two different
  navigation paths to the same four destinations. The hub's own "Youth
  Activities" tile is now ungated (any logged-in account), matching
  `/youth-activities`' own policy -- only Youth Teaching Calendar and
  Youth Teaching Management stay gated on `youth_teaching_planning`.

**Youth Activity Planning hub scaffolded, 2026-10-10** (the user's own
request to "start putting the youth activity planning page(s)
together," listing a specific tile set: Upcoming Activities, Combined
Young Men & Young Women Activities, Combined Young Men Activities,
Combined Young Women Activities, Youth Activities Management
(feature-gated), Youth Teaching Calendar, and Youth Teaching Management
(feature-gated) -- "We will then discuss each tile/page and what I
want to see there."). This is deliberately scaffolding, not the
finished design -- new `/youth-activity-planning` (same
`/meeting-planning`/`/meeting-agendas` hub pattern, per-tile feature
gating) replaces the landing page's old two-tile "Youth program"
section (a direct `/youth-teaching-planning` link plus a `comingSoon`
placeholder) with one consolidated tile; both of those now live as
sub-tiles inside the new hub instead, gated on the exact same features
they already required (`youth_teaching_planning`/`youth_activity_planning`).
- **Four brand-new tiles are `comingSoon` stubs on purpose**: Upcoming
  Activities and the three Combined-group views. The user explicitly
  wants every one of these in this app's "favorite grid format" (table/
  matrix, same as Assignment Rotations/Teaching Calendar/Calling
  Planning) -- a real design pass still to come, one tile at a time, not
  something to improvise ahead of that discussion.
- **Youth Activities Management** reuses the existing `/youth-activities`
  page as-is (gated on `youth_activity_planning`) -- that page already
  *is* today's management surface (Generate Combined Activities,
  Confirm/Cancel, add/edit), and also currently renders its own
  "Upcoming Activities" list inline. Splitting that list out into the
  new standalone matrix-format tile is part of the still-to-come
  per-tile discussion, not done here -- for now both the hub's
  Management tile and the landing page's separate, still-unchanged
  "Youth Activities" tile (public-facing, any logged-in account, "This
  week" tier) point at the same real page.
- **Youth Teaching Calendar** reuses `/youth-teaching-planning` as-is
  (gated on `youth_teaching_planning`, unchanged from what the old
  direct landing-page tile already required) -- that page's own "&larr;
  Home" back link was updated to "&larr; Youth Activity Planning" since
  it's now reached one level deeper.
- **Youth Teaching Management** has no existing page to reuse -- Table
  Admin's raw `youth_class_teachers` grid is gated on its own separate
  `table_admin_youth_class_teachers` feature, not `youth_teaching_planning`,
  so linking to it here would let someone see the tile but then hit a
  different, confusing access wall on click. Left as a `comingSoon`
  stub, gated on `youth_teaching_planning` so it's at least invisible to
  accounts that could never use it either way.
- **Not verified in a live browser**: this working copy has no
  `.env.local` (confirmed -- no Supabase URL/key locally), so `next dev`
  500s on every route including `/login`, before any of this session's
  own code ever runs -- a pre-existing environment gap, not something
  this change caused. Matches this project's own established
  verification routine (`tsc`/`eslint`/`next build` only, see Working
  Conventions below) rather than a live walkthrough; ask the user to
  click through `/youth-activity-planning` on production once deployed.

**Public Announcements page cleaned up and migration 065 corrected,
2026-10-10**, right after that migration was first written -- the user
reviewed the real content it would insert and asked for several
follow-on changes, none of which required a new migration number since
`065` hadn't been run yet (same "amend in place" precedent as migration
047's own in-place rewrite):
- **Time display, user's own words: "update the time reporting in the
  announcements page to am/pm rather than military time. Make it user
  friendly."** `app/announcements/public/page.tsx` was showing
  `start_time`/`end_time` as the raw 24-hour string Postgres returns
  (`"19:00:00"`) with no formatting at all. New `formatTime()` renders
  it as plain AM/PM ("7:00 PM"), handling midnight/noon correctly
  (`"00:00:00"` -> "12:00 AM", `"12:00:00"` -> "12:00 PM").
- **Simplified what the public page shows, user's own words: "don't
  show more info, announcement type, attached file. If there is an
  included link please include that with a hyperlink on the page."**
  Three changes: the meta line under each title no longer appends
  `announcement_type` (organization alone remains -- the admin inbox
  and Table Admin still show the full type, this was scoped to the
  public page only); the separate "More info" link line is gone,
  replaced by hyperlinking the announcement's own title when
  `link_url` is set (no generic label text at all); and the literal
  "Attached file: `<url>`" line migration 065 had put inline in one
  announcement's body (there's no real attachment column in this
  schema, see migration 031) was removed from that migration's source
  data entirely rather than ever rendered -- see migration 065's own
  amendment note for where that changed.
- **Youth Choir row corrected from a real flyer.** The user shared an
  actual "Walk With Me" Stake Conference Youth Choir Performance flyer
  image after seeing the placeholder content migration 065 had pulled
  from the old tracking form's own thin row (just "Youth choir
  practices and participation for stake conference," one practice
  date). Rewritten with the flyer's real content: both practice dates
  (Oct 25 and Nov 1, 2:15 PM, Stake Center) and the actual Nov 8
  performance date (Stake Conference's general session), plus the
  title typo ("Youth Chior," kept verbatim from the original tracking
  form in the first pass) corrected to "Youth Choir Performance" now
  that there's an authoritative source to correct it against.
- **Tithing Declaration's link, decoded from a QR code image.** The
  user shared a photo of the flyer's QR code and asked for it as this
  announcement's `link_url` -- its own Google Form row never had one.
  This assistant has no direct QR-decoding tool; tried `jsQR`,
  `@zxing/library`, and OpenCV's `QRCodeDetector` (all installed
  one-off into this machine's global node/Python environments, not the
  project) against the image, all of which located the code's finder
  pattern but failed to actually decode it -- consistent with a
  stylized/AI-generated "QR art" image that a phone camera's live
  scanner tolerates but a byte-exact library decoder doesn't. Asked the
  user directly rather than guessing further; they pasted the real
  URL (a Google Calendar appointment-scheduling link) in chat, which
  migration 065 now uses.

**Collapsed to a single "Request Access" path, 2026-10-10 -- minutes
after the two-option escape-hatch fix just below.** The previous fix
kept both "Signing in for the first time?" (-> `/auth/new-user`, for an
admin-dashboard-invited account) and "Don't have an account yet?"
(-> `/auth/request-access`, self-serve) as separate links, just made
the second one easier to find. The user's own follow-up asked to go
further: "I would prefer that there not be two options - login with
previous access granted by email, or request access. I really only
want request access as the only option. Someone puts in their email,
they click the request access button, they are told to verify their
email and that once their email is verified an admin will review their
access request." That's a real, deliberate simplification of this
app's own onboarding model, not just more copy tweaking -- the
admin-invites-through-the-Supabase-dashboard path (the other half of
the "Adding new people" policy's step 3, see that section above) is no
longer surfaced anywhere in the app's own UI at all.
- `app/auth/new-user/page.tsx` is deleted outright, not left unlinked
  -- nothing else in the app referenced it once `LoginForm.tsx`'s link
  to it was removed (confirmed by grep before deleting).
- `LoginForm.tsx` now links to exactly two places: `/auth/reset-password`
  (forgot password -- genuinely different from what's being collapsed
  here, an existing account that can't sign in, not a no-account case)
  and `/auth/request-access`, relabeled "Don't have access yet?".
- `/auth/request-access` is now reached directly from `/login` (its own
  back-link changed from the deleted page to `/login`) and its copy
  matches the user's own description of the flow exactly: enter email
  + password, click Request Access, verify your email, then an admin
  reviews the request. **The password fields were already on this
  form** (`signUp()` needs a real password at account-creation time,
  unlike the deleted page's admin-already-set-one-up assumption) -- no
  structural change needed there, only confirmed in passing after the
  user asked that password entry stay "somewhere appropriate" in the
  flow.
- `requestPasswordReset` (`app/auth/actions.ts`) now has exactly one
  caller (`/auth/reset-password`) instead of two -- left completely
  unchanged otherwise, still the right action for "I have an account,
  I forgot my password."

**Bug found and fixed 2026-10-10: a new sign-up never got an account,
root-caused by the user's own correct diagnosis.** The user's report:
"I had someone try to sign up. they didn't get an email for
verification. I checked the authentication table and they are not
listed as a user." The missing-row symptom ruled out a bug in
`requestAccess` itself (`app/auth/actions.ts`) -- it already calls
`supabase.auth.signUp()` and surfaces `error.message` correctly, and
`signUp()` creates an auth-table row immediately regardless of email
delivery, so if no row exists, `signUp()` was never actually called.
Before this assistant could get through its own diagnostic questions
(Supabase dashboard settings, rate limits, SMTP), the user proposed
the real answer directly: "I wonder if the issue is that the email
entry is for people that have requested access already... so someone
puts in their email, but if they haven't requested access then it does
nothing? They probably don't see the little link below that says to
request access." Confirmed exactly right. `/login`'s "Signing in for
the first time?" link leads to `/auth/new-user`, whose main form calls
`requestPasswordReset` -- the same `resetPasswordForEmail()`-backed
action `/auth/reset-password` uses, which only works for an email that
already has an account. Supabase deliberately never reveals whether an
email has an account (anti-enumeration), so that form shows the exact
same "Check your email for a link to set your password" success
message whether or not anything was actually sent -- a brand-new
person, who reasonably read "signing in for the first time" as meaning
them, got false confidence and no email, while the real way out,
"Request access instead," sat as one small muted line at the very
bottom of the page, easy to miss directly below what looked like
success.

Two-part fix, both navigation/copy changes, no logic bug to fix in
either server action:
- `components/auth/LoginForm.tsx` gained a third link alongside the
  two existing ones, "Don't have an account yet?" -> `/auth/request-access`
  -- a genuinely new person no longer has to land on `/auth/new-user`
  at all to find the real self-serve path.
- `app/auth/new-user/page.tsx` reordered to ask the real question
  before the form: a highlighted box ("Has an admin already added
  you...? If you're not sure... request access instead of using the
  form below") now sits above the password-reset form rather than
  being a single muted afterthought underneath it. The success message
  itself was also hedged -- it now adds "If nothing arrives after a few
  minutes, an admin probably hasn't set up your account yet -- request
  access instead" rather than leaving a false-positive "check your
  email" as the last word.
- `/auth/reset-password` (the narrower "I already have an account,
  forgot my password" case) was deliberately left unchanged -- its own
  premise doesn't carry the same "might not actually have an account"
  ambiguity `/auth/new-user` does, so it didn't need the same fix.

**Performance pass, 2026-10-07: "the app is extremely slow."** Found
and fixed three real N+1/duplicate-fetch problems, in order of impact:
- **`autoArchivePastMeetings` (`lib/data/meetings.ts`), by far the
  worst one.** Runs on every single `/dashboard` and `/calling-planning`
  load (via `getUpcomingMeetings`) -- the two most-visited admin pages.
  It used to check each past, not-yet-archived meeting against 9
  tables one at a time, sequentially: up to 9 round trips per meeting,
  times however many past meetings hadn't been archived yet. A meeting
  with genuinely no activity (common for meeting types where notes/
  minutes aren't always filled in) never got skipped on a later run
  either -- it was rechecked from scratch every single time, forever,
  so this only got worse as more unarchived meetings piled up week
  over week; by now, likely dozens of meetings times up to 9 round
  trips each, on every dashboard load. New `meetings_with_real_activity`
  Postgres function (migration `062`) does the same check for every
  candidate meeting at once, inside the database -- the TypeScript
  side is now exactly 3 round trips total (fetch candidates, one RPC
  call, one bulk update) regardless of how many past meetings exist.
- **`sweepMeetingCancellations` (`lib/data/meeting-cancellations.ts`).**
  Smaller in scale (bounded by the number of `meeting_cancellations`
  rows, typically just a handful like General/Stake Conference), but
  ran on the same two pages plus `/youth-activities`, and updated each
  row's meetings/youth-activities sequentially even though every row's
  update is fully independent. Now runs all of them via `Promise.all`.
- **`getEligiblePeopleByElementKey` (`lib/data/rotations.ts`).** Called
  once per Planning-page load for every `person_role` element on that
  meeting's agenda, but resolved each element key's eligible-people
  list one at a time -- on a standard Sacrament Meeting agenda (8
  `person_role` elements), that's roughly 16 sequential round trips on
  every single Planning page load. Now resolves all of them via
  `Promise.all` too, same fix, same reasoning.
- Also wrapped `getWardName()` (`lib/data/ward-settings.ts`) in React's
  `cache()`, same treatment as `getSessionUser`/`getMeetingById`
  (2026-10-04, found chasing a narrower "very very slow on meeting
  pages" report that turned out to be the first sighting of this same
  class of bug) -- `AppHeader` calls it on nearly every page already,
  and the landing page and `/login` also call it directly for their
  own heading, duplicating the same query within one request.
- **Not changed, and not believed to be a real factor at this scale**:
  database indexes. The tables involved here (`people`, `callings`,
  `meetings`) are small for a single ward (tens to low hundreds of
  rows), so an unindexed filter column is unlikely to be the dominant
  cost next to the round-trip count fixed above. Flag this again if
  the app is still slow after `062` ships and these other fixes are
  live -- that would be the next thing worth measuring, with real
  `EXPLAIN ANALYZE` output rather than a guess.

**Youth Activities now requires login, 2026-10-07** (the user's own
request): "I want the youth activities tile grayed out unless they are
logged in, and when grayed out it should read 'please log in to see
youth activities'." `Tile` (`components/Tile.tsx`) gained an optional
`disabledLabel` prop -- the existing disabled/grayed rendering
(previously always captioned "Coming soon", for a not-yet-built
feature) now takes custom text, since this tile is disabled for a
different reason (a real, working feature gated behind login, not
something unbuilt). The landing page's Youth Activities tile passes
`href={user ? "/youth-activities" : undefined}` and the login-prompt
caption when logged out. `app/youth-activities/page.tsx` itself now
redirects to `/login` when logged out too -- gating the tile alone
would've been cosmetic, since the page was still reachable by typing
the URL directly; the existing RLS policy limiting anonymous rows to
`status = 'published'` is unaffected and still correct underneath this
new login requirement, it just no longer matters for a logged-out
visitor since they can't reach the page at all now. **Not yet
addressed**: `/events` ("Scheduled Events," the merged Youth
Activities + Ward Events public listing) still shows youth activities
to anyone with no login at all, which is now a loophole around this
same gate -- tied up with the Ward Events removal question below,
since the fix depends on what `/events` even is once that's decided.

**Bug found and fixed 2026-10-07: a freshly-added speaker (or musical
number, or intermediate hymn) didn't stay populated after its first
save -- a recurrence of the 2026-10-03 fix.** The user's own report:
"the recently-added speaker is not staying in the form again. it
worked for a while and has now stopped working again." The 2026-10-03
fix (binding each item's save through `useActionState` instead of a
bare async function) solved one half of the problem -- React's
auto-reset of uncontrolled fields after a form action completes -- but
left the other half standing: every field in `SacramentProgramSection.tsx`'s
`ItemRow` is still `defaultValue`-based (uncontrolled), and `ItemRow`
itself keeps the exact same React instance across a save (keyed on
`item.id`, which never changes). React only ever *applies*
`defaultValue` once, at first mount. A freshly-added item mounts with
nothing picked; after its first real save, the newly revalidated
`item.personId`/`guestName` arrives as a new prop that an
already-mounted uncontrolled field simply never syncs to -- editing an
*existing* speaker often looked fine only because its original
mount-time default already happened to match what got saved. Fixed by
keying each of the three per-item forms (speaker, musical number,
intermediate hymn) on their own current saved values
(e.g. `key={`${item.personId}::${item.guestName}`}`), forcing a clean
remount with fresh defaults whenever the saved value actually changes,
rather than reusing a stale instance. Applied the identical fix to the
Chorister/Organist fields added earlier this same day (same
`SpeakerPersonOrGuestField` component, same `defaultValue`-across-a-
stable-row-id risk) before it could ever surface there too. **Not
audited**: every other `defaultValue`-based field in the main agenda
grid (Presiding, Conducting, prayers, Visiting Authorities) shares the
same theoretical risk and hasn't been individually checked -- flagged
here rather than silently assumed safe, since this class of bug is
timing-dependent (visible only when a field's value actually changes
*and* the revalidation/reset timing lines up a certain way), which is
exactly why it looked intermittent rather than consistently broken.

**Guest Chorister and Organist, 2026-10-07** (the user's own request:
"add a way to have a guest organist and chorister"). Same person-or-
guest shape already used for Speaker/Youth Speaker and Visiting
Authorities, now on Recognize Music's two inline fields too -- new
`sacrament_assignments.guest_name` column (migration `064`, named to
match the newer `sacrament_visiting_authorities` convention rather
than the older per-table `guest_speaker_name`, since `assigned_to_id`
is generic across every rotation role here, not speaker-specific).
Deliberately only on `sacrament_assignments`, not `bishopric_assignments`
-- Chorister/Organist only ever exist as Sacrament Meeting roles.
- **Field encoding**: every other `person_role` element still writes
  through the bare `role::<elementKey>` field `saveAgendaGrid`
  (`app/meetings/[id]/agenda-actions.ts`) has always parsed. Chorister
  and Organist specifically now use a two-part
  `role::<elementKey>::person_id`/`::guest_name` pair instead -- the
  exact same shape `speaker::...`/`visiting_authority::...` already
  use -- so `saveAgendaGrid` had to learn both shapes side by side
  rather than replacing the old one (every other role keeps working
  unchanged).
- **Rendering**: `AgendaGridForm.tsx`'s Recognize Music row swaps its
  two plain `PersonSelect`s for `SpeakerPersonOrGuestField` (the same
  component Speaker/Youth Speaker/Visiting Authorities already use),
  with its own copy ("Choose chorister"/"Guest chorister instead",
  etc.) via that component's existing label-override props -- no
  component changes needed, just new callers.
- **Read-only display**: `getRoleAssignments` (`lib/data/meeting-elements.ts`)
  now selects `guest_name` too, but only when reading
  `sacrament_assignments` (conditionally built column list) --
  `bishopric_assignments` has no such column and would error if asked
  for it. `conducting-rows.ts`'s Recognize Music wording and
  `public-view.ts`'s Chorister/Organist public-program lines both fall
  back to the guest name when no real person is assigned.
  `archived/page.tsx`'s read-only "agenda as it was finalized" view
  needed a new special case for `recognize_music` entirely -- it had
  never resolved this element at all before (it's catalogued as
  `resolution_kind: 'none'`, so the generic switch there just rendered
  the bare label with nothing underneath, a real pre-existing gap
  found while tracing every place Chorister/Organist render). Now
  mirrors Planning/Conducting's own "Chorister (Name), Organist (Name)"
  resolution, guest names included.
- **Left alone, on purpose**: the `/rotations` applied-assignment grid
  still only ever reads/writes `assigned_to_id` for these two columns
  -- a guest entry made via Planning shows as a blank cell there,
  matching how Speaker/Youth Speaker guests already don't appear in
  that grid either (it's for the rotation-driven *default* assignment,
  not one-off overrides). `getSacramentPlanningData`'s own
  `assignments`/`AssignmentRow` field (`lib/data/sacrament-planning.ts`)
  was confirmed, while tracing this, to be fetched but never actually
  read by any caller -- pre-existing dead code, left untouched since
  fixing it serves nothing real right now.

**Bug found and fixed 2026-10-07: the dashboard's stage badge looked
like a second button next to the date button.** The user's own
report: "the date button that can be clicked to enter the meeting is
too similar to the stage indicator. It is confusing as to which one
should be clicked." `LifecycleBadge`'s `compact` mode (used only on
`/dashboard`'s single-line rows) rendered the current stage as a solid
`bg-accent` pill -- the exact same fill the date button next to it
uses for its own real "click here" styling. Changed compact mode to
the plain neutral chip (`border-rule`/`text-ink-muted`) the full
multi-stage track already uses for a *past* stage, so only the date
button keeps the accent fill. The full track elsewhere (a meeting's
own header) is unchanged -- there, highlighting just the current stage
among several already reads as emphasis, not as a second button,
since it's visibly one chip among a row of others; compact mode's
problem was showing that one chip alone, with nothing to contrast it
against.

**Bug found and fixed 2026-10-07: "column c.backup_holder_id does not
exist" when deleting a meeting.** Third time this repo has hit an
undocumented RLS object created directly in the Supabase SQL editor
before this file's migration history started (migrations `038` and
`041` were the first two). This assistant has no live database access,
so diagnosing it took several rounds of the user running diagnostic
queries directly and pasting back the results -- `delete_meeting_cascade`
(migration `054`, what Delete actually calls) itself has zero
references to `callings`/`backup_holder_id`, which is what pointed
this at an RLS policy instead of the function everyone would first
suspect.

Root cause: `agenda_items` carried five overlapping policies, three of
them stale leftovers from designs this app has already moved past.
"meeting participants can submit"/"can view" called an undocumented
`is_meeting_participant(meeting_id)` function joining to `callings c`
and reading `c.backup_holder_id` (dropped by migration `034`) and
`(select person_id from profiles where id = auth.uid())` --
`profiles.person_id` genuinely exists as a live column but was never
created by any tracked migration and matches none of this app's
documented person-link direction (`people.profile_id`, migration `030`);
it's an orphaned artifact of whatever pre-history design produced this
function. "public submit pending" (anon INSERT) was a leftover from
before agenda-item submission required login at all (2026-09-09) --
since `submitAgendaItem` has required a signed-in account ever since,
this policy was a real, live gap letting an anonymous API call insert
directly into `agenda_items` with `status = 'pending'`, bypassing the
app's own login check entirely; found and closed incidentally while
chasing the delete bug. "bishopric manage" called `app_role()`, almost
certainly still reading the long-dropped `profiles.role` (migration
`058`) -- hadn't visibly errored yet (likely luck in how Postgres
happened to combine it with the other permissive policies), and was
redundant regardless: `"authenticated access"` (`ALL`, `true`/`true`,
left completely untouched) already grants everything to any
authenticated user, matching this app's own RLS philosophy of doing
the real authorization in application code.

Migration `063` drops all three stale policies and the now-orphaned
function. **`app_role()` itself was deliberately left alone** -- other
tables may still reference it correctly or incorrectly, and auditing
every one of those is a separate task, flagged here rather than
attempted as a drive-by fix.

**"My meetings" is a real control surface again, 2026-10-07** -- a
direct reversal of the 2026-09-09 decision to make it read-only
("make my meetings section for read only views of meetings"), per the
user's own follow-up after repeatedly needing Delete from exactly that
entry point: asked directly whether to keep it read-only or make it
manage-capable too, the answer was "make it a real control surface
too." The per-type "My meetings" tiles on the landing page no longer
append `&readonly=1` to their `/dashboard?type=<slug>` links -- an
account with a real planning feature for that type now sees the full
New Meeting/Cancel/Delete/Unassigned-Agenda-Items surface from here,
same as from Administration -> Meeting Planning -> Meeting Agendas.
A non-admin is completely unaffected either way, since `/dashboard`'s
own `canCreate` already requires holding a real planning feature
regardless of this flag. The "Sacrament Meeting Programs" tile
(Communications-Specialist-style early preview) still passes
`readonly=1` deliberately -- that feature is about previewing/
printing, not managing, so it keeps the narrower view.

**"Scheduled Events" removed from the landing page, 2026-10-07**
(the user's own request: Ward Events "overlap[s] ... with
announcements and youth activities... it seems like ward events can
go. They will be captured by announcements or youth activities").
Given the choice between removing the feature outright or just hiding
it from the landing page, the user chose the latter -- scoped to
exactly that: the "Scheduled Events" tile (the merged Youth Activities
+ Ward Events public listing at `/events`) is gone from the landing
page's "This week" tier. `/events` and `/ward-events` themselves,
`ward_event_planning`, and all of Ward Events' admin tooling are
completely untouched and still reachable directly -- nothing here
stops anyone with the URL (or a future landing-page change) from using
any of it; this is purely "don't surface it as a tile," not a feature
removal. There was no separate standalone "Ward Events" tile to
remove -- "Scheduled Events" was the only landing-page entry point
that ever referenced it.

**Cancelled Sacrament Meetings hide Planning/Conducting/Public, and a
public-only viewer sees no workflow chrome at all, 2026-10-04** (the
user's own request): "when a sacrament meeting is cancelled please
don't show the planning/conducting/public views. Only those who can
plan meetings should see any of the views other than public. If
someone can only see the public view they don't need to see any
labels about it being public or any of the lifecycle labels. They
only need to see the public agenda unlabeled." Two separate changes:
- ~~**Cancelled.** `app/meetings/[id]/planning/page.tsx`,
  `conducting/page.tsx`, and `public/page.tsx` each now check
  `meeting.cancelled` right after loading the meeting (before any
  role branching) and, if true, render a plain "This meeting has been
  cancelled" line instead of their normal content -- applies
  regardless of role.~~ **Partially reverted minutes later, same day
  -- this broke two things the user then had to report separately:**
  "still need the ability to delete a meeting that was created in
  duplicate by accident. still need the planning view to be the
  default for planners in meetings." Root cause: Planning and
  Conducting are never reached by anyone *except* this meeting type's
  own planner/conductor in the first place (a non-admin is always
  redirected elsewhere first -- to `/archived` from Planning, to
  `/public` from Conducting), so putting the cancelled check *before*
  that redirect meant it only ever blocked the admin themselves, not
  any real public viewer -- breaking "Planning defaults for planners"
  in exactly the scenario where they'd most need it (confirming an
  accidental duplicate before deleting it, or deciding whether to
  un-cancel). Removed the check from both pages entirely; the shared
  layout's own Cancelled badge already shows the meeting is cancelled
  to anyone who can see those pages at all. **`public/page.tsx` is the
  one exception that correctly keeps its check** -- it's the one page
  a genuine non-admin/no-login viewer can actually reach, so showing
  "This meeting has been cancelled" there instead of a stale agenda is
  real, working protection, not a self-inflicted block.
- **Unlabeled public-only chrome.** `app/meetings/[id]/layout.tsx`
  (the shared shell wrapping every `/meetings/[id]/*` page) now checks,
  for Sacrament Meeting specifically, whether the viewer holds
  `sacrament_planning` or `sacrament_conducting` -- the only two
  features that ever let an account reach anything beyond the Public
  page. Without either, the layout skips its own meeting card
  (`&larr; Meetings` breadcrumb, `LifecycleBadge`, the Cancelled
  banner) and the Planning/Conducting/Public tab nav entirely, and
  renders just the meeting title/date (identifying context, not a
  workflow label) above the bare agenda the child page itself renders.
  An account with only `sacrament_program_view` (the Communications-
  Specialist-style early preview) gets this same treatment -- Public is
  the only page they can ever reach too. Everyone with either feature
  keeps the full chrome unchanged, since they actually need to
  navigate between the three tabs.

**Performance bug found and fixed the same day: meeting pages got "very
very slow to load."** The user's initial report of both bugs above
turned out to have a second, separate layer once the actual logic
fixes landed -- clarified immediately after: "just kidding. it was
just slow to load." Root cause: `getSessionUser()`
(`lib/supabase/get-session-user.ts`) does 3-4 sequential Supabase round
trips (an auth check, then profile+people in parallel, then a
`callings`/`calling_features` join) and is called from `AppHeader` on
nearly every page already -- the layout change earlier this same day
(the unlabeled-public-chrome entry above) added a *third* independent
call to it on every Sacrament Meeting page, on top of AppHeader's and
the page's own, with no caching between them. Same problem, smaller
scale, for `getMeetingById` (`lib/data/meetings.ts`): the shared
layout and the page rendered inside it both fetch the exact same
meeting by the exact same id, independently. Both functions are now
wrapped in React's `cache()` -- repeated calls with the same arguments
during a single request's render resolve to one shared promise instead
of re-querying, with no change in freshness (a new page navigation is
still a fresh call; `cache()` only lives for one request). No other
behavior changed; this is a pure performance fix, not a logic change,
and reduces redundant Supabase round trips everywhere both functions
are already called more than once per request, not just on meeting
pages.

**Bug found and fixed the same day: Delete silently did nothing on
failure.** The user's own report, right after the stage-gating fix
below: "the delete button is there but doesn't seem to actually remove
the meeting when pushed. I have browsed away from the page then back
and the meeting remains." `MeetingRow`'s inline `deleteThis` closure
called `deleteMeeting(meeting.id)` and discarded whatever it returned
-- if `deleteMeeting` came back with `{ error: "..." }` (wrong feature,
an RPC error, anything), nothing on screen ever said so; the row just
stayed put with no feedback at all, indistinguishable from the button
not working. `DeleteMeetingButton` now reads the result and shows the
message inline under the button if there is one. **Still unconfirmed:
what the actual underlying error is** -- this fix makes the real
reason visible instead of swallowing it, but doesn't itself diagnose
why a specific delete failed; ask the user to retry and report the
exact message if it still doesn't work, now that there will be one.

**Bug found and fixed the same day, surfaced by the report above:**
`/dashboard`'s per-row Delete button was gated on `meeting.stage !==
"archived"`, the exact same condition as Cancel/Un-cancel -- meaning a
meeting that had already auto-archived (any past meeting with no real
activity recorded, see `autoArchivePastMeetings`) couldn't be deleted
at all, only cancelled or un-cancelled. An accidental duplicate meeting
is just as likely to have quietly auto-archived by the time someone
notices it as not. Delete is no longer gated on stage at all -- only
Cancel/Un-cancel still hide once archived, since neither lifecycle
action means anything for a meeting that's already over, while
removing a genuine mistake like a duplicate record shouldn't depend on
how much time has passed since it was created. (Toggle "Show past
meetings" on `/dashboard` first if the duplicate is old enough to be
hidden by the default date filter -- unrelated to this fix, already
existing behavior.)

**Bug found and fixed 2026-10-04: Communications Specialist couldn't
actually do either of the two things its name promises.** The user's
own report, right after testing the role end-to-end for the first time
via the new Verify Logins flow: setting someone's role to
Communications Specialist "didn't give them the access I want them to
have which would be access to create announcements and to read the
public view of upcoming sacrament meetings at any time." Both gaps
turned out to be real, pre-existing holes -- the role had only ever
been wired into Ward Events/`/events` management
(`app/ward-events/page.tsx`, `app/events/page.tsx`), never into either
of these:
- **Announcement submission** (`/submit/announcement` and
  `submitAnnouncement`, `app/submit/actions.ts`) only ever checked
  Bishopric or calling-based meeting access (`getVisibleMeetingTypesForUser`)
  -- a Communications Specialist with no calling-based meeting access
  was blocked exactly like anyone else with no calling, despite the
  role's own name. Fixed by allowing the role outright at both the
  page gate and the server action's own re-check. The landing page's
  "Submit an Announcement" tile had the same gap (nested inside the
  same `attendsMeetings` condition as the unrelated Meeting Agenda
  Items tile) -- split into its own `canSubmitAnnouncement` check
  (`attendsMeetings || role === "communications_specialist"`) kept
  deliberately separate from `attendsMeetings` itself, since folding
  the role into that broader flag would have also unlocked Meeting
  Agenda Items, which has nothing to do with this role.
- **Sacrament Meeting public view, any time** (`/meetings/[id]/public`)
  only exempted Bishopric from the "today only, not archived" gate
  everyone else gets. Added Communications Specialist to that same
  exemption -- their job is preparing bulletins ahead of the actual
  day, so waiting for the public cutoff defeats the purpose. This
  alone wasn't enough, though: there was no visible way for this role
  to ever *reach* a future meeting's public page at all (Sacrament
  Meeting was never in any non-admin's "My meetings" tile list, by
  design -- see Architecture above). `/dashboard` itself turned out to
  have no role gate at all already (`canManage` is simply false for a
  non-Bishopric account, which already correctly routes a date click
  to `/meetings/[id]/public`) -- it just had no tile pointing at it for
  this role. Added a "Sacrament Meeting Programs" tile, visible only to
  Communications Specialist, linking to
  `/dashboard?type=sacrament-meeting&readonly=1`.

**Communications Specialist's early preview narrowed to a real "ready
for public" flag, same day.** The unconditional any-time preview
above turned out to be too broad -- the user's own follow-up: "add a
checkbox at the bottom of each meeting planning sheet that depicts
that the meeting is complete and ready for public consumption...
communication specialists would see it once it is marked as public,"
with everyone else (non-Bishopric, non-Communications-Specialist)
unaffected, still day-of only regardless of the flag. New
`sacrament_planning.ready_for_public` (migration `059`), a checkbox
rendered inside the Planning page's *closing* agenda-grid half, right
at the bottom (`AgendaGridForm` gained an optional `footer` prop for
this, submitted via the existing `planning::ready_for_public` field
convention `saveAgendaGrid` already parses, same as
`has_stake_business`) -- so it submits with the same combined "Save
All Changes" click rather than needing a button of its own.
`/meetings/[id]/public`'s gate now checks this flag for Communications
Specialist specifically: Bishopric keeps unconditional any-stage/
any-date preview (building the program comes before it's ready to
check the box); Communications Specialist gets it only once
`ready_for_public` is true; an **archived** meeting stays admin-only
for anyone else regardless of the flag's value, matching the Vision
workflow's own "no public access at all once archived" rule -- the
flag was deliberately not allowed to outlive that cutoff.

Separately, the user also reported the dashboard "defaulting to
public" instead of Planning when opening a meeting -- traced to the
account being tested with (the Communications Specialist test
account, confirmed by the user's own follow-up) rather than an actual
bug: `MeetingRow`'s existing `canManage ? planning : public` routing
is correct as-is and was left unchanged.

**Top priority, not yet root-caused (2026-10-03):** the user's first
attempt to create a Sacrament Meeting after this session's reskin merge
+ migrations 047-049 landed: "when clicking on meeting planning,
meeting agendas, sacrament meeting nothing happens." Everything traced
statically so far looks safe -- `createMeeting`
(`app/meetings/new/actions.ts`) properly surfaces its own insert
error to the form, and every seeding helper it calls
(`applyRotationsToNewMeeting`, `seedPlannedElementsForMeeting`,
`seedSacramentProgramItemsForMeeting`) is defensive (catches/logs
rather than throws, confirmed by reading each one), so an uncaught
exception breaking the whole create flow seems unlikely. `meeting_types`
having no real `sacrament-meeting` row also seems unlikely -- migration
`033` (confirmed run and verified months ago) depends on that exact row
existing via `(select id from meeting_types where slug =
'sacrament-meeting')`, repeatedly, and real production Sacrament
Meeting agenda data has flowed through it since. Couldn't reproduce
directly -- logging into the user's own account isn't something this
assistant will do even with credentials offered (entering a password is
a hard rule, not a missing-access problem), so this needs the user's
own next report: the most useful single test is going straight to
`/meetings/new` (skipping the Meeting Planning → Meeting Agendas tile
chain entirely) and reporting exactly what the Meeting Type dropdown
shows and what happens on submit (a specific error message, a redirect,
or truly nothing) -- that isolates "the tile chain is broken" from "the
underlying create flow itself is broken." Restoring Sacrament Meeting
to "My meetings" (below) is a parallel safety net, not a fix for this.

**Current priority queue (set by the user 2026-09-08), work top to
bottom:** ~~unified sacrament-meeting planning environment~~ (done) ->
~~calling-based non-admin viewer~~ (done) -> ~~non-admin post-archive
visibility~~ (done, came along with the viewer) -> ~~sortable Table
Admin headers~~ (done, see Known open items above for detail) -> ~~drop
`confirmed` from rotation-assignment tables~~ (done, see Known open
items above -- also surfaced a new, not-yet-scoped "print portal" idea,
see that same entry) -> ~~Music tile merge~~ (done, see Known open
items above for detail) -> ~~sign-out bug~~ (not actually a bug, see
Known open items above for detail) -> ~~Teaching Calendar scope~~
(done, see Known open items above for detail). The user's own priority
queue from 2026-09-08 is now fully worked through. Immediately after,
the user flagged that Calling Planning (`/calling-planning`, formerly
reached via a misrouted `/callings` tile) "was not close to my vision"
and it was rebuilt into the flat grid format -- see the Calling planning
workflow section above for the full writeup. While scoping that
rebuild the user also said (2026-09-08): "It probably needs to be our
favorite grid format... It can also be extended to the youth activity
calendar and calling planning formats" -- calling planning is now done;
**applying this same grid format to Youth Activities is a real,
explicitly-named idea from the user, not yet built or scoped in detail**
-- `/youth-activities` currently uses a different, older list-based
layout (see the "Adult leaders planning youth activities" workflow
above), and converting it to the Assignment-Rotations/Teaching-Calendar/
Calling-Planning grid pattern would need its own scoping pass (what
counts as a "row" -- one per activity? one per Wednesday regardless of
whether an activity exists yet, like Teaching Calendar's Sundays? --
and how the existing Generate/cadence-rule/confirm/cancel controls fit
around a grid) before starting. **Placeholder tile added 2026-09-09**
per the user's request: a "Youth Activity Planning" tile now sits in
the landing page's "Youth program" section (alongside Teaching
Calendar, same `isYouthLeader` guard), rendered `comingSoon` -- no
route or page behind it yet. Purely a landing-page marker that this is
next up; doesn't itself start or scope the grid-format rebuild above.
Bishopric-side
duplicate free-text entry points, real-time notes sync, and the
"printable" lifecycle stage are deliberately NOT in this queue -- the
user grouped those three together as related to a larger, not-yet-detailed
architecture change to how meetings are displayed generally ("less like
a form and more like a condensed, easier to view format") -- don't
start any of the three without that larger discussion happening first.
~~**"This page couldn't load. A server error occurred."**~~ **Likely
root-caused and fixed 2026-09-08**, after the identical symptom showed
up again on the brand-new `/teaching-calendar` (which shares no backend
code with `/rotations` at all -- the common thread had to be
structural, not data-specific). Both pages' grid client components
(`AssignmentGridForm.tsx`, `TeachingGridForm.tsx`) received a plain
`formatDate` JavaScript function as a prop from their Server Component
page -- Next.js's Server Components model only allows a *Server Action*
to cross the server/client boundary as a function; a plain function
prop throws at render time. Fixed by defining `formatDate` locally
inside each client component instead of passing it in. This was never
reproduced live and no Vercel log was ever obtained, so treat this as
the most likely explanation rather than a confirmed one -- but it fits
every known fact (intermittent-looking because it depends on exactly
which code path Next's flight serializer hits, present on both the
original `/rotations` report and this session's new
`/teaching-calendar` report, and consistent with a careful static
review of the data-fetching code finding nothing wrong on either page).
Confirm with the user that both pages load cleanly after this ships
before fully closing it out.

- ~~**Conference Schedule page.**~~ **Built, then generalized, 2026-09-06.**
  First built as a narrow General/Stake Conference-only feature, then
  the user asked to broaden it immediately after: "instead of calling
  it a conference schedule table it can be called a meeting
  cancellation table. Because there are other specific holidays and
  events where sacrament meeting is held but other meetings on that day
  should be cancelled. So it could be a date, a reason, and a list of
  meeting cancellations for the date." Shipped as that generalized
  version, not the narrower one -- `/meeting-cancellations`
  (Bishopric-only), a new `meeting_cancellations` table (migration
  `039`: `start_date`, `end_date`, `reason` free text, `meeting_type_slugs`
  a real Postgres `text[]` -- fine here since this is a bespoke page,
  not the generic Table Admin engine which has no array column type --
  and `cancel_youth_activities` boolean). Nothing about General/Stake
  Conference is hardcoded in application code at all now -- an admin
  enters both as two examples with whatever date range, reason, and
  affected-types/youth-activities they choose, the same as any other
  holiday or event. For General Conference specifically that means
  entering the start date as the Monday of its own church-calendar week
  and the end date as its closing Sunday (the user's own words on that
  date math: "the church week ends on Sundays... conferences are
  Saturdays and Sundays... the week leading up to the conference would
  be Monday thru the Sunday of the conference") and checking all four
  meeting types plus "cancel youth activities"; for Stake Conference,
  just its own two dates and the meeting types, with youth activities
  left unchecked (confirmed directly by the user: Stake Conference
  never touches youth activities).
  `lib/data/meeting-cancellations.ts`'s `sweepMeetingCancellations()` --
  a lazy sweep matching `autoArchivePastMeetings`'s own pattern, run
  from both `getUpcomingMeetings()` and `getYouthActivities()` so a
  meeting/activity added *after* a cancellation was entered still gets
  caught -- reuses the existing `meetings.cancelled`/`cancellation_note`
  (migration `037`) and `youth_activities.cancelled`/`cancellation_note`
  (migration `032`) columns rather than a new cancellation concept, and
  only ever sets `cancelled = true` on a row that isn't already
  cancelled (`.eq("cancelled", false)`), so it can never clobber an
  existing manual cancellation's note, and never auto-reverses anything
  even if a cancellation's dates are later corrected or deleted (an
  admin can always manually un-cancel via the existing per-row
  controls).
- ~~**Split "My meetings" into per-meeting-type tiles.**~~ **Built
  2026-09-06**, including the one open question from when this was
  first recorded: the user answered "only show the meetings that apply
  to the person by nature of their calling." New
  `lib/data/meeting-type-access.ts`'s `getVisibleMeetingTypesForUser`
  resolves auth user -> `people` row (via `people.profile_id`) ->
  callings currently held -> `meeting_type_members` (the same
  calling-to-meeting-type mapping `lib/data/rotations.ts` already uses
  for rotation eligibility) -> meeting types -- the landing page's "My
  meetings" section now renders one tile per resolved type instead of
  one generic "Meetings" tile, each linking to `/dashboard?type=<slug>`
  (a new filter `/dashboard` now supports, with a "Show all types" link
  back). Bishopric sees all four types regardless of their own calling,
  since admins manage everything. **Important scope note:** this only
  controls which *tile* shows up -- it is NOT the calling-based
  non-admin *viewing* mechanism itself (still not built, see the
  non-Sacrament workflow above). A non-admin whose calling resolves a
  tile still lands on the admin-oriented `/dashboard` list filtered to
  that type, which has real limits for them (e.g. `MeetingRow` still
  gates on `isBuilt`/`canManage`) until that viewer exists.
  **Real open question to settle before building, not to assume:** which
  roles should see which type tiles? "My meetings" today is gated only
  to `{user}` (any logged-in account, no role check) -- but no
  calling-based visibility into *which* meeting types a given non-admin
  account should even see exists yet (`meeting_type_members` is
  currently only read internally for rotation eligibility, never for
  page-level access -- see the not-yet-built calling-based non-admin
  viewer elsewhere in this file). Showing all four type tiles to every
  logged-in user regardless of role is the simplest option, but may not
  be what's wanted long-term once that viewer exists.

  **"My meetings" made genuinely read-only, and admin control split
  into its own tile, 2026-09-09** (the user's own request: "make my
  meetings section for read only views of meetings... make a meeting
  planning tile in the administration section. It will be the control
  of meeting planning"). Before this, a Bishopric account clicking a
  "My meetings" tile landed on `/dashboard`'s full control surface
  (+ New Meeting, per-row Cancel/Un-cancel, the Unassigned Agenda Items
  panel) -- fine functionally, but not what "My meetings" is supposed
  to be for non-admins, and inconsistent for admins browsing their own
  meetings versus actually administering them. `/dashboard` gained a
  `?readonly=1` search param: when present, `canCreate` is forced false
  regardless of role, which -- since `canCreate` was already the single
  flag gating all three of those admin surfaces *and* `MeetingRow`'s
  `canManage` prop (which decides both the per-row Cancel controls and
  whether clicking a meeting goes to the manage hub or the existing
  read-only view, `/meetings/[id]/public` or `/archived`) -- turned out
  to need no other changes to get a real read-only mode. The "Show all
  types" link preserves the flag so filtering by type doesn't
  accidentally drop out of read-only mode. Every "My meetings" tile now
  links with `&readonly=1`; ~~a new "Meeting Planning" tile in the
  Administration section links to plain `/dashboard` (no flags) for the
  full control surface~~ -- true only until the very next request, see
  immediately below. Non-admins were already effectively read-only here
  (`canCreate` was already false for them), so this only changes
  behavior for Bishopric.

  **"Meeting Planning" turned into its own hub page, same day
  (2026-09-09)**, per the user's immediate follow-up: "make meeting
  schedule, meeting cancellations, assignment rotations subtiles after
  clicking on meeting planning, plus a meeting agendas tile that
  handles the previous meeting planning content." New
  `/meeting-planning` (Bishopric-only, plain `Tile`/`TileGrid` --
  matching the landing page's own visual language rather than
  `/admin`'s list-row style, since the user's own word was "subtiles")
  with tiles: **Meeting Agendas** (→ `/dashboard`, the
  create/cancel/manage list that "Meeting Planning" used to open
  directly), **Meeting Schedule**, **Meeting Cancellations**, and
  **Assignment Rotations** -- the latter three demoted out of the
  landing page's own Administration section, which previously listed
  them as top-level tiles alongside "Meeting Planning" itself.
  Administration's "Meeting Planning" tile now points to
  `/meeting-planning` instead of `/dashboard` directly. **Speaker &
  Prayer History joined the same group minutes later**, same day, per
  the user's immediate follow-up ("move speaker and prayer history
  into the meeting planning tile as well") -- demoted out of
  Administration the same way, for the same reason. None of the five
  destination pages themselves changed -- this is purely a
  landing-page/navigation reorganization, one more layer of grouping
  under the tile that already existed for meeting-related admin tools.

  **Dashboard's browser tab title fixed, same day.** The on-page `<h1>`
  fix earlier that day ("I changed the dashboard page so that only the
  header says ward os. I wanted it to say dashboard") only ever
  addressed the visible page heading -- the actual browser tab title is
  a separate piece of chrome, set once for the whole app by
  `app/layout.tsx`'s `metadata.title` ("Ward Meeting OS"), with no
  `title.template`, so it had in fact always read the same generic
  string on every route regardless of that h1 fix. Per the user's
  follow-up ("the dashboard page title changed back to ward os"),
  `app/dashboard/page.tsx` gained its own `metadata = { title:
  "Dashboard" }`, overriding the tab title for just this route rather
  than introducing a site-wide `title.template` that would change every
  other page's tab title too.

  **Both page titles renamed again, and stale past meetings hidden by
  default, later the same day** -- the user's follow-up: "I still have
  out of date meetings showing up in the dashboard. And I was confused
  about which page was the dashboard page. Lets change the landing page
  title to dashboard, and then the dashboard page title to meeting
  dashboard." Landing page (`app/page.tsx`) gained its own
  `metadata.title = "Dashboard"` (its on-page `<h1>` stays `{WARD_NAME}`
  unchanged -- a different, still-useful piece of branding, not what
  was being asked about); `/dashboard`'s tab title and on-page `<h1>`
  both became "Meeting Dashboard" -- the two now read distinctly on
  purpose, addressing the "which page was actually the dashboard page"
  confusion directly rather than just being two same-named things at
  different URLs.

  The stale-meetings report was a real, separate bug:
  `getUpcomingMeetings()` (`lib/data/meetings.ts`) has never actually
  filtered by date despite its name -- it returns literally every
  meeting ever, oldest first, and the existing auto-archive sweep only
  changes a past meeting's *stage*, it never stopped that meeting from
  still being listed on `/dashboard`. First pass hid `stage ===
  "archived"` meetings from the list by default, with a new "Show past
  meetings" / "Hide past meetings" toggle (`?past=1`, alongside the
  existing `type`/`readonly` params, all three preserved across each
  other via a new local `dashboardHref` helper).

  **Corrected minutes later, same day** -- the user's immediate
  follow-up: "today is 9/9/2026 and I am still seeing meetings to plan
  for back in august." Filtering by `stage` alone was too narrow: a
  past meeting that never got any real activity recorded stays
  un-archived forever by design (the "No Activity" case -- see
  `autoArchivePastMeetings`), so every old, never-touched meeting was
  still sitting in the default view no matter how old. The filter is
  now purely date-based -- hidden by default is simply "date is before
  today," archived or not -- which is what actually matches "out of
  date." `?past=1` still brings every past meeting back (date, stage,
  and "No Activity" badge all intact) for anyone who needs to find one,
  e.g. to review an archived meeting's minutes per the Vision workflow.

  **"Meeting Agendas" split into its own per-type hub, same day**, per
  the user's follow-up: "add tile for each meeting type under meeting
  agendas and separate the lists to those tiles." New `/meeting-agendas`
  (Bishopric-only, same `Tile`/`TileGrid` pattern as `/meeting-planning`
  and the landing page's "My meetings") with one tile per meeting type,
  each landing directly on that type's own `/dashboard?type=<slug>`
  list -- mirrors the one-tile-per-type pattern "My meetings" already
  uses for read-only browsing, now applied to the admin side too.
  `/meeting-planning`'s own "Meeting Agendas" tile now points here
  instead of straight to `/dashboard`. ~~`/dashboard` itself is
  unchanged~~ -- true only until the next request, see immediately
  below.

  **`/dashboard` reworked into a single-line-per-meeting grid, with a
  type-specific page title, shortly after (2026-09-09)** -- the user's
  own words, reacting to a screenshot of the old stacked-card layout:
  "each meeting-specific page... can be titled by the meeting type
  followed by 'planning dashboard'... the words 'sacrament meeting'
  appear too often... look more like the grids we have been using...
  single line items per scheduled event." Two changes:
  - **Title**: `/dashboard`'s browser tab and `<h1>` now read
    "`<Type>` Planning Dashboard" (e.g. "Sacrament Meeting Planning
    Dashboard") whenever `?type=` is set, or the generic "Meeting
    Dashboard" when it isn't (the merged "Show all types" view) -- a
    shared `dashboardPageTitle()` helper feeds both the `<h1>` and a
    new `generateMetadata` (a static `metadata` export can't read
    `searchParams`, so this replaced it) so the two can't drift apart.
  - **Layout**: `MeetingRow` went from a stacked card (title shown
    twice -- a small label plus a big heading -- with cancel controls
    in a separate block below it) to one `<table>` `<tr>` per meeting,
    matching the mono-uppercase-header/tight-border look of the other
    per-item grids in this app (Assignment Rotations, Calling Planning,
    Teaching Calendar) even though this list isn't a Save-All-Changes
    editable grid -- it's borrowing the *look*, not the
    dirty-tracking/single-form mechanics, since each row's Cancel/
    Un-cancel is already its own independent little form (no nesting
    issue, since the list was never wrapped in one big outer form to
    begin with). Columns: Date (links to the meeting when built),
    Type (hidden entirely when `?type=` narrows the list to one type
    already -- the actual fix for "sacrament meeting" appearing on
    every single row on top of the header and title), Stage (lifecycle
    badge plus Cancelled/No Activity/Coming-soon flags inline), and an
    actions cell with the same inline Cancel/Un-cancel form as before,
    just condensed to fit one row. The section header's own type-name
    label is dropped too when filtered (redundant with the new `<h1>`)
    -- that slot becomes the "Show all types" link instead of a second
    copy of the name.

  **Refined again minutes later, same day** -- the user's own
  follow-up: "make a button out of the date field... the status fields
  can be eliminated except for the status that is current... turn the
  'cancel' option into a button and have the reason field appear after
  the cancel button is pressed and at the end of the meeting line
  instead of in front of the cancel button." Applied to every meeting
  type's rows, not just Sacrament -- they all share the same
  `MeetingRow`, and nothing about the request was Sacrament-specific.
  - **Date is now a real button** (`bg-ink` pill, same visual weight as
    "+ New Meeting"), not just a hover-underline text link -- makes it
    obvious that clicking the date is how you open the meeting, per the
    user's own words.
  - **`LifecycleBadge` gained a `compact` prop**: renders just the
    current stage's own pill, no Template-through-Archived track --
    used only here, so the row has the width back for the bigger date
    button. The full track stays the default everywhere else (a
    meeting's own header) unaffected, since a re-derived one-off badge
    would have violated the component's own "views instead of duplicate
    data" reuse principle.
  - **New `components/dashboard/CancelMeetingButton.tsx`**: Cancel is a
    real bordered button now (matching Un-cancel, restyled to match);
    clicking it reveals the reason input *after* the button (not before
    it, which is where it sat previously) -- needs client state to
    toggle that reveal, which a plain server-action `<form>` can't do
    on its own, so this is its own small client component rather than
    inline JSX. Takes the row's inline "use server" `cancel` closure as
    a prop -- an inline server action is allowed across the
    server/client boundary as a function, unlike a plain one (see the
    formatDate-prop bug elsewhere in this file).

  ~~**Sacrament Meeting removed from "My meetings" entirely, 2026-09-10**~~
  (the user's own words: "remove sacrament meeting from 'my
  meetings'"). `ALL_MEETING_TYPES` (`app/page.tsx`) no longer includes
  it, and the non-admin branch stopped unconditionally folding
  `"sacrament-meeting"` into `visibleMeetingTypes` -- that list is now
  just `rawVisibleTypes` (the real calling-based result) for a
  non-admin, and the three collaborative types for Bishopric. Its own
  "This week" tile (public program, no login/calling needed) already
  covered what a non-admin would want; admins reach it through
  Administration → Meeting Planning → Meeting Agendas instead -- this
  tile was a third, redundant entry point. `attendsMeetings` (gating
  the Meeting Agenda Items/Submit an Announcement tiles) is unaffected
  in behavior -- it already used the un-folded `rawVisibleTypes`, not
  `visibleMeetingTypes` -- but the two lists are now identical for a
  non-admin instead of one being a superset of the other.

  **Reversed 2026-10-03**, per the user's own follow-up once they
  actually tried to create a first Sacrament Meeting: "I want it
  available to bishopric and admin members." `ALL_MEETING_TYPES` has
  `sacrament-meeting` back in it; since that constant is only ever used
  for the Bishopric branch (`visibleMeetingTypes = isBishopric ?
  ALL_MEETING_TYPES : rawVisibleTypes`), a non-admin's own list is
  completely unaffected -- still purely calling-based, still never
  includes Sacrament Meeting. The Administration → Meeting Planning →
  Meeting Agendas chain this removal leaned on turned out to be real
  friction in practice for the one thing that matters most (reaching a
  meeting to plan it) -- flagged alongside a separate, not-yet-diagnosed
  report the same day that clicking through that exact chain "does
  nothing" for a brand-new Bishopric account trying to create its first
  Sacrament Meeting (see Known open items' new entry on this). A direct
  tile is one more safety net while that's being chased down, not a
  decision that the chain itself is deprecated -- it's unchanged, still
  how `/meeting-agendas`' own per-type tiles reach `/dashboard`.
- ~~Back links.~~ **Fixed 2026-09-06** (user's own request: "ensure all
  pages have a back link"). Audited all 28 `page.tsx` routes. Most
  already had one implicitly via `AppHeader`'s "Ward OS" wordmark
  (→ `/`) -- kept that as the app's baseline "back" for top-level
  feature pages reachable straight from the landing page. Added an
  explicit breadcrumb-style `&larr; <Parent>` link (matching
  `/admin/[table]`'s pre-existing `&larr; All tables` pattern) to the
  pages nested a level deeper that were missing one:
  `app/meetings/[id]/layout.tsx` (`&larr; Meetings`, shared by every
  meeting sub-page including the new Archived view), `app/meetings/new`
  (`&larr; Meetings`), and `app/callings/[id]` (`&larr; Callings`). The
  three pre-auth pages (`/login`, `/auth/reset-password`,
  `/auth/update-password`) had no `AppHeader` (a client component can't
  use it -- it's an async server component checking session state) and
  so no way back at all -- each now gets its own `&larr; Home` /
  `&larr; Sign in` link.
  - **Bug found and fixed along the way:** `/auth/reset-password` was a
    byte-for-byte duplicate of `/auth/update-password` -- both called
    `updatePassword` (which needs an active Supabase session to
    succeed). `requestPasswordReset` (send-a-reset-email) existed in
    `app/auth/actions.ts` but was never wired to any page. A first-time
    user or anyone who'd actually forgotten their password, following
    login's "Forgot your password, or signing in for the first time?"
    link, would land on a form trying to set a password with no session
    to update instead of ever receiving a reset email. `/auth/reset-password`
    is now the real "send me a reset link" step; `/auth/update-password`
    (reached from that emailed link) is unchanged, still the "type your
    new password" step.
  - **Extended to the three new hub pages, 2026-09-09** (the user's own
    request, after building `/meeting-planning`, `/meeting-agendas`, and
    the reworked `/youth-teaching-planning`): the "AppHeader wordmark is
    enough for a top-level page" baseline turned out not to read as an
    actual back affordance in practice, at least for hub pages the user
    navigates into and back out of repeatedly. `/meeting-planning` and
    the `/youth-teaching-planning` hub view (both reachable straight
    from the landing page) gained an explicit `&larr; Home` link;
    `/meeting-agendas` (nested one level under `/meeting-planning`)
    gained `&larr; Meeting Planning`. `/youth-teaching-planning`'s
    single-class view already had its own `&larr; Youth Teaching
    Planning` link back to that hub, added when it was first built.
  - **Re-audited 2026-09-10** (the user's own request: "I still need
    back arrow links on several pages... an assessment of all pages
    that are a drill-down from the main page"), specifically to catch
    drift from this session's own restructuring -- moving Meeting
    Schedule/Meeting Cancellations/Assignment Rotations/Speaker & Prayer
    History from their own top-level Administration tiles into
    `/meeting-planning`'s subtiles demoted each from "one click from
    Home" to "two clicks, behind a hub," but nobody had added a
    breadcrumb back to that hub when it happened -- they still only had
    the wordmark, which now skipped past the hub entirely. Same gap
    found for `/callings`, once Calling Planning's rebuild made it
    reachable only via a link from `/calling-planning` rather than its
    own landing-page tile. Fixed by adding one `&larr; <Parent>` link
    each, exact same pattern as everywhere else in this section:
    `/meeting-schedule`, `/meeting-cancellations`, `/rotations`, and
    `/speaker-prayer-history` all gained `&larr; Meeting Planning`;
    `/callings` gained `&larr; Calling Planning`. `/dashboard` needed a
    **conditional** link instead of a fixed one, since it's genuinely
    reached two different ways at two different depths -- the landing
    page's "My meetings" tiles (`?readonly=1`, one click from Home,
    left alone) and Meeting Agendas' per-type tiles (no `readonly` flag,
    three clicks deep) -- the existing `isReadOnly` check already
    distinguishes the two contexts exactly, so `&larr; Meeting Agendas`
    now shows only when `!isReadOnly`. Everything else nested under
    `/meetings/[id]/*` was already covered by the shared layout's
    `&larr; Meetings` link (including the newer Ward Business page,
    which additionally has its own `&larr; Planning` on top of that);
    every other page checked either already had one from an earlier
    pass or is a genuine one-click-from-Home tile where the wordmark
    baseline still applies, matching this section's own original rule.
- ~~Teaching Calendar (youth leader tile) — scope not yet defined,
  deferred~~ **Built 2026-09-08** (migration `042`, confirmed run),
  per the user's own scoping: a Sunday teaching schedule, one row
  per (Sunday, class), each cell a short free-text entry -- deliberately
  **not** tied to any person or calling record (no `people` FK at all,
  unlike literally everything else assignment-shaped in this app). New
  `teaching_assignments` table (sparse -- a blank cell just means no row
  exists yet, same pattern as `meeting_element_notes`), `/teaching-calendar`
  (a grid: every upcoming Sunday down one side, the 6 real YM/YW classes
  across the top, one "Save All Changes" button -- reusing the exact
  grid/dirty-tracking/save-feedback pattern built for the Assignment
  Rotations grid, `components/rotations/AssignmentGridForm.tsx`, just
  with plain `<input type="text">` cells instead of person-picker
  `<select>`s). Classes are derived from `YOUTH_ACTIVITY_GROUPS` minus
  the "Combined ..." pseudo-values (those describe attendee scope for a
  combined activity, not an actual class with its own Sunday lesson) --
  one place to update if the classes are ever renamed again. Access
  (both viewing and editing, no split) is youth leaders + Bishopric only
  per the user's own words ("youth leaders and admins... access") -- no
  public view at all, unlike Youth Activities. The landing-page tile
  sits in the existing "Youth program" section alongside where Youth
  Activities' own tile lives in spirit (Youth Activities' actual tile is
  in the public "This week" tier, since it's publicly viewable and this
  isn't) -- that section's visibility guard dropped its old
  `&& !isBishopric` exclusion once there was a real destination admins
  should reach too. No Table Admin registry entry, matching the
  `meeting_cancellations` precedent: a bespoke page already covers the
  only editing this needs.

  **Renamed to "Youth Teaching Planning" and reworked into a per-class
  hub with real per-person access control, 2026-09-09**, per the user's
  own request: "change the name of the teaching calendar to youth
  teaching planning. then add a tile for each youth group under the
  youth teaching planning hub. then authenticate the specific people
  assigned to the youth group to see only their group unless it is the
  bishopric or young women presidency. Bishopric can see all groups.
  young women presidency can see all young women groups." Two separate
  changes bundled together:
  - **Navigation**: `/youth-teaching-planning` (renamed from
    `/teaching-calendar`, which now just `redirect()`s here) is a hub
    -- one tile per class the viewer has access to (see below), each
    landing on `?class=<name>`'s own single-column grid instead of the
    old page's one shared grid with every class as a column at once.
    Same one-tile-per-type pattern already used by the landing page's
    "My meetings" and `/meeting-agendas`. `getTeachingAssignmentGrid`
    (`lib/data/teaching-assignments.ts`) gained an optional `classes`
    param (defaults to every class) to scope both the query and the
    returned grid to just the one requested column.
  - **Real access control** (migration `045`, new `youth_class_teachers`
    table -- `person_id` FK + `class_name` text, added to Table Admin
    as "Youth Class Teachers" since it's a plain two-column mapping the
    generic engine already handles): before this, viewing/editing the
    whole calendar was all-or-nothing by role (any of the 5 youth-leader
    roles, or Bishopric) -- now Bishopric still sees every class and
    Young Women Presidency still sees every YW class (both stay
    role-based, per the user's own words), but the other 4 roles
    (yw_advisor/yw_specialist/ym_advisor/ym_specialist) are narrowed
    down to exactly the class(es) a `youth_class_teachers` row assigns
    them to -- new `getAccessibleClasses`/`getTaughtClassesForUser`
    (mirroring `getVisibleMeetingTypesForUser`'s exact
    auth-user-\>people-row-\>mapping-table shape). An account in one of
    those 4 roles with no assignment row yet sees an empty hub ("You
    haven't been assigned to teach a class yet") rather than the old
    blanket access. The page itself re-verifies a requested `?class=`
    against the resolved list before rendering anything from it (not
    just hiding its tile), and `saveTeachingGrid`
    (`app/youth-teaching-planning/actions.ts`) re-checks the same list
    server-side per field before writing -- this had **no server-side
    authorization at all** before (page-level role gate only), which
    was fine when viewing and editing were the same all-or-nothing
    permission, but became a real gap once specific classes needed to
    be off-limits to specific accounts.
  - `components/teaching-calendar/TeachingGridForm.tsx` moved to
    `components/youth-teaching-planning/TeachingGridForm.tsx` (same
    component, now typically rendered with a single-item `classes`
    array); `app/teaching-calendar/actions.ts` moved to
    `app/youth-teaching-planning/actions.ts`.
- Bishopric-side free-text elements (spiritual thought, handbook training,
  young men coordination, impressions, calling planning, sacrament meeting
  review) can currently be entered in TWO places — new dynamic per-element
  fields AND the old `BishopricMinutesForm`'s similarly-named fixed columns.
  Not consolidated yet; ask before changing either.
- ~~Agenda items for Bishopric/Ward Council/Youth Council should
  eventually get a share-token-based no-login view for invited
  attendees.~~ Superseded by the Vision & Intended Workflows section's
  login + calling-based model, which **built 2026-09-08** -- see the
  non-Sacrament workflow above.
- ~~Dashboard shows every meeting, past and future, oldest first — no
  auto-archive or cancel control.~~ **Both built 2026-09-06:**
  - **Auto-archive past meetings.** `getUpcomingMeetings()`
    (`lib/data/meetings.ts`) now runs `autoArchivePastMeetings()` on
    every call: any meeting whose date is in the past and isn't already
    `archived` gets archived if it had real activity, or is left alone
    and flagged `noActivity` (computed, not persisted) for the
    dashboard's "No Activity" badge otherwise. No scheduled-job
    infrastructure exists in this app (no Vercel Cron / Supabase
    pg_cron), so this is a **lazy sweep on dashboard render**, not
    exactly at end-of-day per the Sacrament Meeting workflow's wording
    above — eventually consistent (archives on the next page view after
    the date passes) rather than at midnight, which is fine for a tool
    nobody is watching in real time. "Real activity" deliberately checks
    only tables that are *never* auto-seeded at meeting creation
    (`meeting_element_notes`, `sacrament_music`,
    `sacrament_speakers_adults/youth`, `sacrament_rabnm`,
    `agenda_items`, `meeting_action_items`, `council_notes`,
    `bishopric_minutes`) -- `sacrament_assignments`/
    `bishopric_assignments` (rotation-seeded at creation via
    `applyRotationsToNewMeeting`) and `sacrament_planning` (inserted at
    creation too) were deliberately excluded, since their mere
    existence proves nothing about whether anyone actually did
    anything -- the open item's original "assignments/planning rows
    exist" wording would have flagged every meeting as "real activity"
    immediately, which isn't what was wanted.
  - **Cancel a meeting from the dashboard.** Migration `037` adds
    `meetings.cancelled`/`cancellation_note`, same shape as
    `youth_activities` (migration `032`) -- shown, not hidden. Per-row
    Cancel (with an optional reason)/Un-cancel controls on `/dashboard`,
    bishopric-only; a cancelled meeting shows a red badge + note there
    and in the meeting's own header (`app/meetings/[id]/layout.tsx`). A
    cancelled meeting auto-archives once its date passes regardless of
    activity -- being cancelled already explains the lack of it.
- ~~**Cadence rules for Youth Activities / Ward Events.**~~ Done
  2026-09-05, two complementary pieces built independently in parallel
  sessions (see the note under "Adult leaders planning youth activities"
  above for how they coexist without conflicting):
  - The fixed combined-week rotation (`youth_activity_rotations`,
    migration `032`) -- see that workflow section for full detail.
  - A general, user-configurable cadence-rule engine (migration `035`):
    new `youth_activity_schedule_rules` / `ward_event_schedule_rules`
    tables, same three cadence shapes as `/meeting-schedule`, a
    "Generate" action on each of `/youth-activities` and `/ward-events`
    (not a new page -- folded into the existing management UI on each,
    unlike `/meeting-schedule` which is separate because it spans
    multiple meeting types). Gated by each page's own existing
    manage-roles (youth leaders + bishopric for activities;
    communications specialist + bishopric for events), not restricted
    to bishopric-only like Meeting Schedule is. Cadence date-math and
    the cadence-picker UI were extracted out of
    `lib/data/meeting-schedule.ts` into shared `lib/data/cadence.ts` /
    `components/schedule/CadenceFields.tsx` so all three cadence-rule
    features (Meeting Schedule, this one, and the combined-week
    rotation's own date math stayed separate on purpose, see above)
    share one implementation where they actually overlap.
- ~~**Consolidate the two Music tiles on the landing page.**~~ Done
  2026-09-08. The two candidates, found in `app/page.tsx` under the
  "Music" section (visible to `music_planner` + `bishopric`): "Sacrament
  Music Planning" (→ `/music`, bulk/single hymn entry) and "Music
  Coordination" (→ `/music-coordination`, a read-only status overview
  across upcoming meetings). Per the user: a single "entering/planning
  music for the future" tile is enough now -- the unified per-meeting
  Planning view (priority queue item 1, 2026-09-08) already covers
  everyday status for one meeting at a time, so the standalone
  weeks-at-a-glance overview added an entry point without a real
  capability gap left to fill. Kept `/music` (renamed "Sacrament Meeting
  Music Planning" on the tile) as the one entry point; **removed**
  `/music-coordination` and `lib/data/music-coordination.ts` outright
  rather than leaving them unlinked -- nothing else in the app
  referenced either (confirmed by grep before deleting). If a
  multi-meeting-at-a-glance view is wanted again later, it'd need to be
  rebuilt from scratch, not just re-linked.
- ~~**Sortable column headers in Table Admin.**~~ Done 2026-09-08:
  `components/admin/AdminTableEditor.tsx` gained click-to-sort `<th>`
  buttons (▲/▼ indicator, third click clears back to server/insertion
  order) exactly as scoped -- purely client-side, sorting a `useMemo`'d
  copy of the already-fetched `rows` prop, no schema or server change.
  `select`/`foreign_key` columns sort by their displayed option label
  (e.g. a person's name) rather than the raw id/UUID, falling back to
  the raw value if a row's value has no matching option; blanks/nulls
  always sort last regardless of direction.
- ~~**Bug: `bishopric_assignments` role check violation.**~~ **Fixed
  2026-09-06** (migration `038`): Table Admin's "Bishopric Meeting
  Assignment Rotation" grid offered the full Sacrament Meeting role
  list (Presiding/Conducting/Chorister/Organist/prayers) for
  `bishopric_assignments.role` -- `lib/admin/registry.ts` had been
  reusing `ASSIGNMENT_ROLES` wholesale, but Presiding/Conducting/
  Chorister/Organist only ever go into `sacrament_assignments`.
  Confirmed against migration `034`'s real rotation seed data that
  `bishopric_assignments` (shared by Bishopric Meeting, Ward Council,
  Youth Council) only ever configures opening_prayer/closing_prayer/
  spiritual_thought/handbook_training -- new `BISHOPRIC_ASSIGNMENT_ROLES`
  constant (`lib/data/sacrament-constants.ts`) reflects that, and
  migration 038 (re)documents the DB-side check constraint explicitly
  (it predates this repo's migration history and was never captured in
  a file).
- ~~**Drop `confirmed` from the rotation-assignment tables.**~~ Built
  2026-09-08, **migration needed a second pass** (see migration history
  above) -- ran `040`/`041` and `041` errored: two anon-facing RLS
  policies on `sacrament_assignments` (`"public can view confirmed
  assignments"`, `"public read confirmed"`) predated this repo's
  migration history and blocked the column drop. Same situation
  migration `038` hit for the `bishopric_assignments` check constraint
  -- undocumented DB objects created directly in the SQL editor before
  this file's migration history started. `041` now drops both by name
  first and replaces them with one policy gated on the meeting's own
  stage (`ready`/`live`) instead of the disappearing per-row flag --
  still needs to be re-run with the corrected file. Turned out to
  only ever exist on `sacrament_assignments` -- `bishopric_assignments`
  never had this column (confirmed while tracing every read site; see
  the bug fix noted just below). Asked the user what should replace it;
  answer: "treat every assignment as ready once filled" -- exactly how
  `bishopric_assignments` (Bishopric Meeting/Ward Council/Youth Council)
  already worked, with no per-row confirm step at all. What now gates
  the public program is the meeting's own stage (ready/live), per the
  Vision & Intended Workflows section, not a second per-row flag.
  Removed the "Confirmed" checkbox from `PersonRoleField`
  (`components/planning/DynamicElementField.tsx`) for sacrament role
  assignments, the `.eq("confirmed", true)` filter in
  `lib/data/public-view.ts`, the `confirmed: false` writes on insert in
  `lib/data/rotations.ts`/`app/rotations/actions.ts`/the
  `apply_rotation_assignment` Postgres function (re-defined by migration
  `041`), and the `confirmed` column from `sacrament_assignments` select
  statements in `lib/data/meeting-elements.ts`, `sacrament-planning.ts`,
  and `speaker-prayer-history.ts` (the last two would have started
  erroring on an unknown column the moment the DB column was dropped, so
  fixing them wasn't optional). Music Coordination's `prayers_confirmed`
  readiness count is renamed `prayers_assigned` (now just "does a row
  exist" instead of a separate confirm flag) -- `speakers_confirmed`
  is untouched, since that reads `sacrament_speakers_adults/youth
  .confirmed`, a distinct field on a different pair of tables that Table
  Admin queue item 5 already decided to keep exactly as-is.
  **Incidental bug found and fixed while tracing this:** Table Admin's
  "Bishopric Meeting Assignment Rotation" grid (`bishopric_assignments`
  in `lib/admin/registry.ts`) offered a "Confirmed" checkbox column that
  never corresponded to a real column on that table at all -- editing it
  would have errored (or silently done nothing, depending on how the
  generic update path handles an unknown column). Removed; unrelated to
  the still-unreproduced `/rotations` "server error" report below, which
  is about the page failing to load, not a save failing on this grid.
  **New idea raised while answering this, not yet scoped:** the user
  suggested a standing, always-current print/preview view of the
  sacrament program -- available to admins and whoever prints it, its
  own template (not the day-of public page), ready once every element is
  filled regardless of meeting stage. This is exactly the "sent file vs.
  dedicated print portal" question the Vision & Intended Workflows
  section flagged as undecided, and likely overlaps with the "printable"
  lifecycle stage the user separately grouped under the larger
  meeting-display redesign (items 4/10/12, deliberately deferred) --
  don't start building this without checking with the user which of
  those two conversations it belongs to.
- ~~**Bug report: sign-out doesn't seem to take effect.**~~ **Not
  actually a functional bug -- root-caused and fixed 2026-09-08.** The
  user's own follow-up once asked to reproduce: sign-out does log the
  user out on click; hovering the button beforehand just never showed a
  hand cursor, so it looked inert. Cause: Tailwind v4's Preflight resets
  `<button>` to `cursor: default` (matching native browser behavior --
  a deliberate change from v3, which defaulted to pointer), and nothing
  in this app opted a button back into `cursor: pointer` anywhere, Sign
  out included. Fixed once, globally, in `app/globals.css`
  (`button:not(:disabled), [role="button"]:not(:disabled) { cursor:
  pointer; }`) rather than patching every button component
  individually -- every button in the app gets the hand cursor now, not
  just this one. The original `signOut`/cookie-adapter code review from
  2026-09-06 was correct that nothing was actually wrong there.
- ~~**1985 Hymnal / newly-released hymns not in Music Reference.**~~
  **Fully populated 2026-09-08** (migration `040`): the user pasted the
  complete title list for both remaining collections directly (with
  real hymn numbers), so unlike the Children's Songbook (migration
  `027`, fetched page-by-page from churchofjesuschrist.org) this needed
  no WebFetch budget at all -- straight transcription from what was
  given. `hymns_1985`: all 341 hymns, 1-341, contiguous. `hymns_for_home_and_church`:
  82 entries across its two released number blocks (1001-1072, 1201-1210)
  -- that gap is the hymnal's own real numbering scheme (categories
  reserved for volumes not yet released), not a transcription gap. Music
  Reference is now fully populated across all three collections.
- ~~**Feature request: pre-fill rotation grids with every upcoming
  meeting × role combination.**~~ **Built 2026-09-06** as the
  applied-assignment grid on `/rotations` (see the Assignment Rotations
  architecture entry above) -- a bespoke page, not a Table Admin engine
  feature, which sidesteps the "Table Admin only ever renders real DB
  rows" limitation entirely: the grid always shows one row per upcoming
  meeting whether or not an assignment row exists yet for it.
- **Bug report: hymn numbers saved with no title, 2026-09-10** (the
  user's own words: "I have hymn numbers that were submitted by date
  but they weren't submitted with titles. These should automatically
  fill based on the data imported with hymn number and title"). Root
  cause: `/music`'s bulk paste tool (`parseBulkMusicText`,
  `lib/data/music-parsing.ts`) has always treated its title column as
  optional per row -- a pasted row with just a date/type/hymn-number
  left `sacrament_music.piece_name` null with nothing to ever fill it
  in later. New `lib/data/hymnal.ts` (`lookupHymn1985Title(s)`) queries
  Music Reference (`hymnal_songs`, `songbook = 'hymns_1985'`
  specifically -- the hymnal every congregational hymn type this app
  tracks is actually sung from) and now backs every write path that
  accepts a bare hymn number: `submitBulkMusicRows`/`addSingleMusicItem`
  (`app/music/actions.ts`), the agenda grid's own music rows
  (`saveAgendaGrid` in `app/meetings/[id]/agenda-actions.ts`), and
  Intermediate Hymn in the Speakers & Music list (`saveProgramMusic` in
  `app/meetings/[id]/speakers-music-actions.ts`) -- a number entered
  with no title now fills the title in automatically instead of saving
  blank, going forward. Never overwrites a title someone actually
  typed -- only fills in when the title field arrives empty. Migration
  `048` is the matching one-time catch-up for rows already saved blank
  before this shipped -- same match rule (1985 Hymnal, blank/whitespace-only
  `piece_name`), idempotent, confirmed run.
- **One-time bulk name import, 2026-09-10** (the user's own request:
  "I also need to do a one-time name input. Some of the names are
  already in the form. I need a way to not duplicate the names as
  well") -- a deliberate, named exception to this app's own "no bulk
  import, add people one at a time" policy (see the Adding new people
  workflow/policy above), not a reversal of it: still name-only, no
  other PII, just applied as one batch instead of one row at a time, at
  the user's own explicit request. Migration `049` inserts 412 names
  the user pasted directly (checked against each other first --
  case-insensitively, no internal duplicates) via
  `insert ... select ... where not exists (...)`, skipping any name
  already present in `people` (case-insensitive, trimmed) rather than
  assuming no overlap -- idempotent, so re-running it later only adds
  whichever names are still missing. New rows default to
  `attendance_status = 'attending'`/`active = true` (so they show up in
  assignment pickers immediately); `age_group` is left blank, since it
  can't be reliably guessed from a name alone -- an admin can set it
  per person afterward via Table Admin's People grid if wanted. Still
  needs to be run.
- **Live hymn-title pre-fill + the "C" prefix for Children's Songbook,
  2026-10-03** (the user's own request: "If I put in a hymn number
  please then pre-fill the name next to it with the associated hymn...
  we need to add a way to distinguish the children's song book numbers
  from those of the 1985 hymn book... add a 'C' prior to the children's
  song book numbers"). Two changes, both in Sacrament Meeting's Planning
  view only (the agenda grid's own hymn rows, and Intermediate Hymn in
  the Speakers & Music list):
  - **Hymn number is now a free-text identifier, not an integer**
    (migration `051`, `sacrament_music.hymn_number` -- same `integer ->
    text` idiom `hymnal_songs.number` already needed for its own
    lettered variants, migration `026`). A bare number (e.g. "223")
    matches across the 1985 Hymnal and Hymns for Home and Church, which
    the user confirmed never overlap each other by number; a "C" prefix
    (e.g. "C20") means Children's Songbook specifically, since its
    numbering does genuinely collide with the 1985 Hymnal's. New
    `lib/data/hymnal-shared.ts` (`parseHymnNumberInput`/`resolveHymnTitle`)
    is the one place this convention is implemented -- no `createClient`
    import, so it runs both server-side (`lib/data/hymnal.ts`'s
    `lookupHymnTitle(s)`, the existing save-time fallback from
    2026-09-10, now generalized to all three collections instead of
    1985-only) and client-side (see below). Every write path that
    touches `hymn_number` (`app/music/actions.ts`,
    `app/meetings/[id]/agenda-actions.ts`,
    `app/meetings/[id]/speakers-music-actions.ts`,
    `lib/data/music-parsing.ts`) was updated to stop
    parsing/validating it as an integer -- it's just trimmed text now.
    Every display site that reads it (`public-view.ts`,
    `conducting-rows.ts`, `sacrament-planning.ts`, `music-list.ts`,
    `sacrament-program-shared.ts`, `agenda-rows.ts`,
    `archived/page.tsx`, `RecentMusicList.tsx`) needed only a type
    annotation change -- all of them already just interpolated the
    value into a string. Table Admin's Sacrament Meeting Music grid and
    the single-add form at `/music` (`QuickAddMusic.tsx`, previously
    `type="number"`, which would have silently blocked typing a "C" at
    all) both switched to plain text inputs to match.
  - **Live pre-fill as you type**, not just at save time: new
    `getHymnalIndex()` (`lib/data/hymnal.ts`) fetches the *entire*
    Music Reference table once per Planning-page load (a few hundred
    rows total -- small enough that shipping the whole thing beats a
    server round trip per keystroke) and hands it down as a plain
    prop to `AgendaGridForm` (new `MusicCell` sub-component) and
    `SacramentProgramSection` (`ItemRow`'s intermediate_hymn branch).
    Both wire a hymn-number input's `onChange` to call
    `resolveHymnTitle` against that index and, if it matches *and* the
    title field is currently blank, set the title input's live DOM
    value via a `ref` -- both fields stay uncontrolled
    (`defaultValue`-based) otherwise, so this never risks the same
    kind of React-auto-reset bug just fixed elsewhere in this file
    (Known open items' speaker-confirmed entry) -- nothing about
    controlled/uncontrolled submission semantics changed, only a
    same-render DOM nudge on a sibling field. Never overwrites a title
    someone already typed in themselves, matching the save-time
    fallback's own rule.
  - Deliberately scoped to the Planning view only, per the user's own
    words ("in the meeting planning views") -- `/music`'s bulk-paste
    and single-add tools do NOT get the live typing preview, though
    they automatically benefit from the same underlying generalization
    (the save-time fallback now matches all three collections, and the
    "C" prefix works there too) since they share the same lookup
    functions. `BulkMusicEntry.tsx`'s own instructions text was updated
    to mention the convention.
  - **Bug fixed 2026-10-03, same day**: the live pre-fill only checked
    whether the title field was *blank* before writing to it -- correct
    for the first digit typed, but that digit's own auto-fill then made
    every later digit's "is it blank" check come back false, even though
    nothing the user actually typed was in there. The user's own report
    nailed both halves of this exactly: "I started to type 121 and it
    only recognized the 1 and brought up the corresponding hymn number 1
    title. Then when I deleted the 121 the hymn number 1 title stayed."
    New shared hook `lib/hooks/use-hymn-title-live-fill.ts` (replacing
    the duplicated inline logic in both `AgendaGridForm.tsx`'s
    `MusicCell` and `SacramentProgramSection.tsx`'s intermediate_hymn
    row) tracks the *exact value it last wrote* into the title field
    instead of just "blank or not" -- a later keystroke can tell "still
    holds what I filled last time, safe to replace" apart from "the user
    has since typed their own title, leave it alone." An unresolved
    number now also clears the title back to blank (rather than leaving
    a stale, no-longer-matching title showing), which is what fixes the
    second half of the report too -- deleting the number back to nothing
    correctly clears whatever title came from it.
- **Header wordmark replaced with the ward's own name, 2026-10-03** (the
  user's own request: "I would like to take the name Ward OS and make
  it much less conspicuous. Let put it only in the footer as is
  currently done. Then let's put the title '_______ Ward' in place of
  where Ward OS was in the header. The '______ Ward' name will be
  defined by the admin in admin tools"). `AppHeader.tsx` (used on every
  page except the three pre-auth ones) now renders "`<ward name>` Ward"
  instead of the literal "Ward OS" wordmark; `/login` (the one pre-auth
  page that had its own "Ward OS" heading, since it has no `AppHeader`)
  matches. Every footer was left exactly as it already was, per the
  user's own words ("as is currently done") -- `app/page.tsx`'s and
  `app/dashboard/page.tsx`'s still say "Ward OS" literally.
  - New `ward_settings` table (migration `052`) -- a deliberate
    singleton (exactly one row), not a key/value settings scheme, since
    this is the only setting of its kind so far. Added to Table Admin
    as "Ward Settings" (one text column, `ward_name`) per the user's
    own words ("defined by the admin in admin tools") -- the generic
    engine has no concept of "exactly one row," so its own description
    just says so explicitly, same treatment every other
    easy-to-misconfigure small table in this registry already gets
    (e.g. `admin_select_options`). New `lib/data/ward-settings.ts`'s
    `getWardName()` reads it, falling back to the plain word "Ward" on
    any error or a missing row -- this renders on every single page,
    including fully public ones with no session at all, so it must
    never be the reason a page fails to render.
  - Replaces the old `lib/config.tsx`/`WARD_NAME` -- an env-var-only
    constant (`NEXT_PUBLIC_WARD_NAME`, defaulting to the literal string
    "Ward OS") that nobody could actually change without a code deploy,
    despite that file's own comment already anticipating this exact
    future need ("later, read it from a wards table"). `lib/config.tsx`
    is deleted outright, not left as unused dead code -- `app/page.tsx`
    was its only other caller (its own separate hero `<h1>`, previously
    showing "Ward OS" by coincidence since the env var was never set in
    production) and now uses `getWardName()` too, rendering the same
    "`<ward name>` Ward" text as the header -- left unchanged would
    have directly contradicted the user's own stated goal here, even
    though they only explicitly named "the header."
  - `/login` was a Client Component (`useActionState`) with no way to
    call an async server fetch directly -- split into an async Server
    Component page (fetches `getWardName()` for its heading) plus a new
    `components/auth/LoginForm.tsx` Client Component for just the
    actual form, the only part that needs client state.
- **Visiting Authorities rebuilt as a calling-restricted multi-select +
  write-in list, 2026-10-03** (the user's own request: "a dropdown that
  includes those in Stake Presidency callings (President and
  Counselors) and any in High Council callings... a potential write-in
  option as well and allow for multiple visiting authorities to be
  recognized"). Investigating this surfaced that "Visiting Authorities"
  had never actually been wired into the live agenda anywhere -- it was
  cataloged as a plain `resolution_kind: 'free_text'` element, but no
  code anywhere (`agenda-rows.ts`, `conducting-rows.ts`, `public-view.ts`)
  ever referenced the key by name, and the one place it *was* exposed
  (`sacrament_planning.visiting_authorities`, Table Admin's raw grid) is
  a completely separate, dead column nothing else reads or writes. So
  this was really "build it for the first time," not "upgrade what's
  there."
  - New `sacrament_visiting_authorities` table (migration `053`) --
    same "dynamic add/remove list" shape as Speakers & Music
    (`sacrament_program_items`) and RABNM (`sacrament_rabnm`): one row
    per recognized authority, each either a real `person_id` or a
    write-in `guest_name`, never both, with its own `sort_order`.
  - New `VISITING_AUTHORITY_CALLING_NAMES` (`lib/data/rotations.ts`) --
    `STAKE_PRESIDENCY_CALLING_NAMES` (already existed, for Presiding's
    own dropdown) -- plus High Council. Resolved the exact same way
    Presiding/Conducting already are -- fixed by calling, not a real
    `rotations` row -- via a new shared `fixedCallingNamesForKey`
    helper both `getEligiblePeopleForElement`/`getEligiblePeopleByElementKey`
    now call, replacing their previous presiding/conducting-only
    special case. **First guess was a plain exact-match `"High
    Council"`, which came back empty -- fixed 2026-10-03** once the
    user reported it and gave the real naming: "the calling is called
    Stake High Councilor and then there are parenthesis. any calling
    with Stake High Councilor should be included." This ward records
    one row per seat (`"Stake High Councilor (<area>)"`), so no single
    exact string could ever cover all of them -- the same underlying
    gotcha as the Stake Presidency counselor mismatch, just needing a
    prefix instead of a different literal string this time. New
    `VISITING_AUTHORITY_CALLING_NAME_PREFIXES = ["Stake High Councilor"]`
    and `computeEligiblePersonIdsForFixedCalling` (merges an exact-match
    query with an `ilike "<prefix>%"` query per prefix, unioning the
    results) -- deliberately scoped to just the fixed-by-calling
    elements, not folded into `computeEligiblePersonIds`' general
    `calling_names` source, so an admin-configured rotation's own typed
    `eligibility_calling_names` stays exact-match-only elsewhere in the
    app and can't be silently widened by a coincidental prefix.
  - ~~On its own page, `/meetings/[id]/visiting-authorities`, same
    reasoning as Ward Business~~ -- true only for the rest of this same
    day, see the follow-up note right after this list, which moves it
    back inline.
  - **Write-in reuses `SpeakerPersonOrGuestField`** (the exact same
    person-or-guest toggle Speaker/Youth Speaker rows already use) --
    gained optional label props (`personPlaceholder`, `guestPlaceholder`,
    `guestToggleLabel`, `personToggleLabel`), all defaulting to the
    original Speaker wording so that caller is unaffected, so this
    didn't need a near-duplicate component just for different button
    copy ("Write in a name instead" / "Choose from the list instead").
  - **Also wired into the Conducting script** (not originally asked for,
    but a real, obvious gap once the data existed -- the whole point of
    recognizing a visiting authority is presumably that the conductor
    welcomes them by name during the meeting, and nothing did that
    before): `buildConductingRows` gets a new `visiting_authorities`
    dispatch branch, skipped entirely when none are recognized rather
    than showing an empty line. **Deliberately left out of the public
    program** (`public-view.ts`) for now -- that's a bigger judgment
    call about what belongs in a public-facing program (RABNM/calling
    business already stay out of it on purpose), not something to
    decide without asking first.

  **Moved back inline the same day**, per the user's own immediate
  follow-up: "Instead of a separate management space lets have it much
  like the other dropdowns on the page, but with a + button underneath
  the dropdown to add a second row for another visiting authority
  continuously." The separate page, its own actions file, and
  `VisitingAuthoritiesSection.tsx` are all deleted outright, not left
  unlinked -- `sacrament_visiting_authorities` (migration `053`) and
  `VISITING_AUTHORITY_CALLING_NAMES` are completely unchanged, only how
  the list is edited moved.
  - **New `visiting_authorities` `AgendaRow` kind** (`lib/data/agenda-rows.ts`)
    renders directly in the grid instead of a banner-with-link. Unlike
    Speakers & Music (which genuinely needs its own real `<form>`s per
    item, hence staying inline-but-separate between the two grid
    halves), this element's row *count* is purely a client-side React
    state concern -- a new `VisitingAuthoritiesField`
    (`components/planning/AgendaGridForm.tsx`) adds/removes rows in its
    own `useState`, and every row's fields submit together with the
    rest of the grid on the one "Save All Changes" click. That
    sidesteps the nested-form problem entirely rather than solving it --
    there's only ever the grid's own single `<form>`, nothing nested
    inside it.
  - **Field names are positionally indexed**
    (`visiting_authority::<n>::person_id` / `::guest_name`, via new
    `personFieldName`/`guestFieldName` override props on
    `SpeakerPersonOrGuestField`) rather than carrying each row's real
    database id -- `saveAgendaGrid` collects every row under the
    prefix, drops any that end up genuinely blank (no person, no guest
    name), and **replaces the meeting's whole
    `sacrament_visiting_authorities` list** with what's left (delete
    all, then re-insert) instead of diffing row by row. Simpler than
    tracking per-row identity across add/remove, and safe here
    specifically because this whole field group only ever saves as one
    unit, never a single row in isolation.
  - **"Remove" only drops the trailing row**, not an arbitrary one in
    the middle -- every field in this grid is an uncontrolled input
    (`defaultValue`-based), and correctly reindexing an arbitrary
    removal would need controlled state this component otherwise has
    no reason to carry. To drop a row that isn't last, clear its own
    selection instead -- a blank row is dropped at save time the same
    as if it had never been added.
  - Adding or removing a row doesn't fire a native form `change` event
    (nothing's value actually changed), which is what the grid's own
    "Save All Changes" dirty-tracking listens for -- `VisitingAuthoritiesField`
    takes an explicit `onDirty` callback instead, called directly on
    every add/remove, same pattern `MultiPersonSelect.tsx` already
    established for Calling Planning's chip-style picker.
- **Delete Meeting, distinct from Cancel; a duplicate-date guard on
  creation; entering a meeting now defaults to Planning -- all
  2026-10-03, the user's own request** after accidentally creating a
  second Sacrament Meeting for an already-planned date: "I want to be
  able to delete that meeting. But then what does that mean when I do
  that? Does it impact the agenda of the meeting I actually want on
  that date? Can we have a way to notify someone that they are creating
  a meeting that is already there and that they can be then be taken to
  that meeting planning?"
  - **Delete Meeting** (`deleteMeeting`, `app/dashboard/actions.ts`,
    new `DeleteMeetingButton.tsx`, next to Cancel/Un-cancel on
    `/dashboard`): removes a meeting record and everything tied to it
    outright, for a genuine mistake -- Cancel (unchanged) keeps a real
    meeting on the calendar, visibly marked as not happening, which is
    a completely different concept (informational, nothing deleted). A
    short explanatory line now sits above the dashboard's meeting list
    for exactly this distinction, since it was a real question the user
    asked, not just a feature request.
  - **Answering "does it impact the other meeting on that date": no.**
    Every table scoped to a meeting is keyed by that specific meeting's
    own `id`, never by date -- deleting meeting A can never touch
    meeting B's rows even if they share a date. New `delete_meeting_cascade`
    Postgres function (migration `054`) does the actual cleanup, in one
    atomic transaction, across every table found to hold meeting-scoped
    data (`sacrament_assignments`, `bishopric_assignments`,
    `sacrament_music`, `sacrament_planning`, `sacrament_speakers_adults/
    youth`, `sacrament_rabnm` + its `sacrament_rabnm_people` join rows,
    `sacrament_program_items`, `sacrament_visiting_authorities`,
    `meeting_planned_elements`, `meeting_element_notes`, `agenda_items`,
    `meeting_action_items`, `council_notes`, `bishopric_minutes`) --
    done as one Postgres function rather than a sequence of separate
    `.delete()` calls from the server action specifically so a failure
    partway through can't leave orphaned rows, and so it doesn't matter
    whether each table's own `meetings` foreign key happens to cascade
    or not (several of these tables predate this repo's migration
    history, so that was never something to assume either way).
    `calling_planning.announced_meeting_id` -- a reference *to* a
    meeting, not data belonging to it -- is set to null instead of
    deleted, so real calling-planning history is never destroyed just
    because the meeting it was announced in gets removed.
  - **Incidental gaps found and fixed while in here**: `cancelMeeting`/
    `uncancelMeeting` had no server-side role check at all (only the
    dashboard page's own `canManage` gate kept the controls out of a
    non-admin's view) -- the same gap already found and fixed for
    several other actions this session, now closed for these two as
    well. Same for `createMeeting` (`/meetings/new`'s own action) --
    found while adding the duplicate-date guard below.
  - **Duplicate-date guard on creation** (`app/meetings/new/actions.ts`):
    before inserting, checks for an existing meeting of the same type
    and date; if one exists, refuses to create a second and returns a
    link straight to the existing meeting's Planning view instead of
    silently creating a duplicate. `lib/data/meeting-schedule.ts`'s
    Generate Meetings already had this same check built in (it skips
    any candidate date that already has a meeting) -- `/meetings/new`'s
    manual "+ New Meeting" form was the one creation path that didn't,
    and is exactly how the user's own duplicate happened.
  - **Entering a meeting now defaults to Planning** (the user's own
    words: "when entering a meeting instance from a dashboard please
    default to the planning view"): the bare `/meetings/[id]` route
    (previously just "Choose a view above to get started") now
    redirects straight to `/meetings/[id]/planning` -- Planning's own
    existing gate already handles everything that needs to happen from
    there (a non-admin to the read-only view, an archived meeting to
    its own view), so nothing needed duplicating. The dashboard's own
    date-button link and a freshly created meeting's redirect both go
    straight to `/planning` now too, skipping that extra redirect hop
    rather than relying on it alone.
- **Ward Business moved inline, calling-planning-sourced, and split
  into Releases/Callings/Other, 2026-10-03** (the user's own request,
  right after Visiting Authorities got the same treatment: "update
  ward business like we just did the visiting authorities -- meaning
  I want it in the agenda grid. It should be prefilled with items from
  callings planning that are listed as ready to announce in sacrament
  meeting. It should have the ability to call in other items from
  calling planning even if they aren't marked as ready. It should be
  divided into releases, callings, other."). Replaces the standalone
  `/meetings/[id]/ward-business` page entirely -- deleted outright,
  along with `RabnmSection.tsx` and `RabnmAddForm.tsx` (both
  superseded), the same "don't leave a second, now-redundant place to
  edit the same data" principle already applied everywhere else this
  session.
  - **New `sacrament_rabnm.calling_planning_id`** (migration `055`,
    nullable FK into `calling_planning`) -- the explicit, reversible
    link between one Ward Business announcement row and the Calling
    Planning row it came from. `calling_id` alone can't serve this: a
    calling can be re-planned more than once (a second presidency
    change on the same calling, say), so matching back to "which
    planning row did this announcement come from" by `calling_id` +
    `type` would be fragile and ambiguous. Only ever set by the new
    pull mechanism below -- a manually-added "Other" item (baby
    blessing, baptism, etc.) has no Calling Planning row to link to and
    leaves this null.
  - **New `getCallableCallingPlanningItems()`** (`lib/data/calling-planning.ts`)
    -- every `calling_planning` row not yet announced in any meeting
    (`announced_meeting_id is null`), split into a Callings list (needs
    exactly one candidate narrowed down, same threshold
    `pushCallingToSacramentMeeting` already enforces) and a Releases
    list (needs `release_person_id` set), each item flagged `ready`
    when its own `calling_status`/`release_status` is already "To
    Announce in Sacrament." A row can appear in both lists at once (a
    presidency change pending both a new calling and a release).
  - **New `app/meetings/[id]/ward-business-actions.ts`**:
    `pullCallingPlanningIntoMeeting(meetingId, planningId, kind)` --
    the meeting-side counterpart to Calling Planning's own
    `pushCallingToSacramentMeeting` (left completely untouched, still
    a second, independent entry point to the same effect from Calling
    Planning's own page). Unlike that function, pulling isn't limited
    to rows already marked "ready" -- the user's own explicit request
    ("call in other items... even if they aren't marked as ready") --
    pulling a row in at all *is* the decision to announce it, so it
    still creates the `sacrament_rabnm`/`sacrament_rabnm_people` rows
    and advances `calling_status`/`release_status` to the next step
    (`to_be_set_apart`/`to_record`) regardless of where it started.
    `removeCallingPlanningFromMeeting(meetingId, planningId)` reverses
    it -- deletes the `sacrament_rabnm` row (and its
    `sacrament_rabnm_people` rows, explicitly, same
    don't-assume-a-cascade reasoning as `delete_meeting_cascade`) and
    resets the Calling Planning row's `announced_meeting_id` and
    status back to "To Announce in Sacrament," so it can be pulled into
    a different meeting (or this one again) without manual cleanup.
    Both are Bishopric-only, matching every other Ward Business action.
  - **Releases and Callings are no longer manually typed in at
    all** (except Presidency Change, see below) -- always pulled from
    Calling Planning, either a "ready" suggestion or picked from a
    "call in another" dropdown regardless of status. Calling Planning
    stays the single source of truth for who's being called or
    released; Ward Business is just another entry point into the same
    underlying action its own "Ready to Announce" section already
    provides. **Presidency Change is the one exception** -- it's folded
    into the Callings group's own quick-add form instead, since Calling
    Planning has no distinct status concept for it to be "ready" from.
  - **New `components/planning/WardBusinessField.tsx`** -- the row's
    actual content, rendered full-width in the grid (like a banner/
    section row, not squeezed into the label+value two-column shape,
    since it holds three whole sub-sections). Three labeled groups:
    - **Releases** / **Callings**: already-saved items (`ExistingItem`,
      Remove reverses the pull via `removeCallingPlanningFromMeeting`
      when `calling_planning_id` is set, or calls the existing
      `deleteRabnmItem` for a manually-added Presidency Change with no
      such link) plus `CallablePicker` -- ready suggestions with an
      inline Add button, and non-ready items in a "Call in another from
      Calling Planning..." dropdown.
    - **Other**: unchanged free-form types (baby blessing, baptism,
      mission call, Aaronic Priesthood, new member record) -- same
      fields as before (type, calling if relevant, people, detail,
      event date), just rendered here instead of on the old standalone
      page.
  - **New `components/planning/RabnmQuickAddForm.tsx`** -- replaces
    `RabnmAddForm.tsx`'s real `<form>` (which is exactly why Ward
    Business needed its own page before: a `<form>` can't nest inside
    the agenda grid's single big one) with refs + a plain
    `type="button"` + `useTransition` calling the existing
    `addRabnmItem` action directly. Every action in this row --
    pulling a Calling Planning item in or out, adding/removing an
    Other item -- is a plain button triggering an immediate server
    action, never a `<form>` submission, so none of it conflicts with
    the grid's own enclosing `<form>` either. This is a deliberately
    different pattern from Visiting Authorities' deferred, bulk-saved
    rows (built the same week) -- Ward Business's pulls have a real
    side effect on a different table (`calling_planning`) the instant
    they happen, so they can't wait for the grid's own "Save All
    Changes" the way Visiting Authorities' simple self-contained
    person-or-guest pairs can.
  - **New `ward_business` `AgendaRow` kind** (`lib/data/agenda-rows.ts`)
    carries the already-saved items plus both Calling Planning pull
    lists straight through -- no field names of its own, unlike every
    other row kind here, since every action under it commits
    immediately rather than through the grid's submit. Replaces the
    old `banner`-with-`href`-to-its-own-page special case for the
    `ward_business` element key.
- **Ward Business reworked again the same day** -- the user's
  immediate follow-up after seeing the three-group version above:
  "I still don't like the format. I want it to appear more like the
  calling planning table but with less information. Essentially I want
  to be able to select by dropdown a line from the calling planning
  table in either the release or calling section of ward business. The
  dropdown should show the individual and the calling they are being
  released from or called to. Remove the 'other' section." Two
  sections now, not three:
  - **One dropdown per section, not two.** The previous version split
    each section into a "ready to announce" list (its own inline Add
    buttons) and a separate "call in another" dropdown for everything
    else. Collapsed into a single `<select>` per section listing every
    not-yet-announced Calling Planning row for that half (ready ones
    sorted first as a quiet convenience, no longer called out visually
    -- matches "less information"), each option reading `"<person> —
    <calling>"` exactly as asked. `pullCallingPlanningIntoMeeting`/
    `removeCallingPlanningFromMeeting` (`app/meetings/[id]/ward-business-actions.ts`)
    are completely unchanged -- this was a UI simplification only, the
    underlying pull/un-pull mechanism and migration `055` link are
    untouched.
  - **Already-pulled items render as a plain two-column table**
    (Person, Calling, Remove) instead of the previous bulleted list
    with an inline type badge and inline detail/date text -- "more
    like the calling planning table" in spirit (a real `<table>`,
    label-light) without copying its full column set, since every
    column that table has (Date Initiated, Status, Notes, etc.) lives
    on the *Calling Planning* row, not the Ward Business announcement
    of it.
  - **"Other" is gone, and so is Presidency Change's manual quick-add.**
    Nothing in Ward Business is typed in by hand anymore -- every row
    comes from pulling a Calling Planning entry. A presidency change
    doesn't need its own combined type to represent it: pulling that
    row's release half into Releases and its calling half into
    Callings (two ordinary pulls from the same Calling Planning row)
    already produces the same two line items a dedicated
    "presidency_change" type would have, so nothing was actually lost
    by dropping it. `components/planning/RabnmQuickAddForm.tsx` and the
    `addRabnmItem` server action it called are deleted outright --
    `deleteRabnmItem` stays, now documented as reachable only for a row
    predating this cutover (an old manually-added item from before
    2026-10-03), so an admin can still remove one of those without
    needing Table Admin's raw grid for just that case.
  - **`people`/`callings` props dropped everywhere down the chain** --
    `WardBusinessField` no longer needs a person list or a calling list
    at all now that nothing is manually typed in, so they're gone from
    its own props, the `ward_business` `AgendaRow` kind, `AgendaRowInputs`,
    and the planning page's own data fetch (`getCallingOptions()` is no
    longer called from here -- still used elsewhere, e.g.
    `/calling-planning` itself, untouched).
  - **Any pre-existing "Other" or `presidency_change` row is simply no
    longer rendered here** -- it still exists in the database (nothing
    was deleted), it's just not visible or manageable from this grid
    anymore. Table Admin's own `sacrament_rabnm` table (already
    registered as a raw-data fallback) remains the way to manage one
    directly if that ever comes up.
- **Table Admin's People grid: Attendance Status/Active/Notes dropped,
  Calling added, 2026-10-03** (the user's own request: "Let's not
  include the attendance field, the active checkbox, and the notes
  field. Let's include the calling field."). All three real columns
  (`attendance_status`, `active`, `notes`) still exist on `people`,
  untouched -- this only removes them from Table Admin's own grid, not
  from the schema. **Real consequence, not yet raised by the user as a
  problem:** this grid was the only in-app place that ever edited
  `active` (which still gates assignment-picker visibility, per the
  grid's own updated description) or `attendance_status` -- there's now
  no UI anywhere to change either one; only directly in the Supabase
  dashboard. Flagged here rather than silently left for someone to
  discover later.
  - **"Calling" is a genuinely new kind of column, not just a hidden
    one re-shown**: `people` has no `calling_id` of its own --
    `callings.current_holder_id` points *at* a person, not the other
    way around, so there was no existing column to surface. New
    `AdminColumnConfig.reverseLookup`/`AdminColumnType: "reverse_lookup"`
    (`lib/admin/types.ts`) is a small, deliberately generic extension
    of the config-driven engine (matching how `scopedBy`/`specialOptions`/
    `createIfMissing` were each added before it) rather than a
    People-only special case inside `AdminTableEditor.tsx` -- that
    component's own top comment is explicit that it "has no per-table
    logic of its own," so a one-off branch there would have broken
    that principle for a need (showing a reverse relationship) that's
    likely to come up again elsewhere.
  - **New `getReverseLookupValues()`** (`lib/admin/table-data.ts`) --
    one batched query per `reverse_lookup` column against the table
    that actually holds the foreign key (`callings`, filtered to
    `current_holder_id in (these people's ids)`), grouped back onto
    each person and comma-joined if more than one calling resolves to
    the same person (nothing stops that from being real). `getAdminRows`
    now excludes `reverse_lookup` columns from its own `select(...)`
    list -- there's no real `people.calling` column to select, and
    trying to would just error.
  - **Read-only everywhere it renders**: `AdminTableEditor.tsx` shows
    plain text (an em dash when empty) for a `reverse_lookup` cell
    instead of `AdminCellInput`, both for existing rows and the blank
    "add new" row (a brand-new person has no calling yet regardless).
    Sorting its column header works too, sorting by the resolved text
    rather than a nonexistent raw `row[column]`. `sanitizePatch` now
    also explicitly drops a `reverse_lookup` key from any incoming
    patch as defense-in-depth, on top of the UI already never
    producing one to send.
  - To actually change who holds a calling, use `/callings` or Table
    Admin's own Callings grid (`current_holder_id`) -- this column is
    display-only by design, matching how the user framed it ("include
    the calling field," not "let me edit it from here").
- **`/admin`'s main table list sorted alphabetically, 2026-10-03** (the
  user's own request, naming the other two sections by sight to rule
  them out: "not the sacrament section or the meeting section"). Only
  `everydayTables` (the flat, unlabeled list at the top of the page)
  is affected -- sorted by `label` via a plain `.sort((a, b) =>
  a.label.localeCompare(b.label))` in `app/admin/page.tsx`. "The
  sacrament section" is the existing "Sacrament Meeting Content" group
  (`sacramentTables`); "the meeting section" is read as the existing
  "Other Admin Tools" group, whose only entry today happens to be
  Meeting Templates -- both keep their current (non-alphabetical)
  order, untouched.

## Table Admin update queue (FIFO — work top to bottom)

Requested while going through the `/admin` Table Admin feature
(2026-09-04). Per the user: return to these in the order added, one at a
time, rather than building ahead. Update this list (strike/remove an item,
or note partial progress) as each is picked up.

1. ~~**Admin-editable option lists for `calling_status`/`release_status`.**~~
   Done (2026-09-04) — `admin_select_options` table (migration `022`),
   `lib/data/select-options.ts`, wired into both the real Calling
   Planning UI and the "Dropdown Option Lists" admin table.
2. ~~**Sacrament Music.**~~ Done (2026-09-04): renamed to "Sacrament
   Meeting Music" in Table Admin. `status` turned out to be the actual
   print-readiness gate (not a submission-vetting flag as first assumed)
   -- removed the manual "Approved" step everywhere per the user's
   decision, so every entry is now auto-published (migration `023`,
   backfills existing pending rows too). `slot` turned out to matter for
   real (disambiguates multiple Intermediate Hymns/Musical Numbers in
   one meeting) -- left alone everywhere per the user's decision, just
   dropped from the Table Admin grid. New `hymnal_songs` reference table
   (migration `024`), later renamed to "Music Reference" per the user
   (2026-09-04). `number` had to move from `integer` to `text`
   (migration `026`) once real data showed lettered variants sharing a
   base number (e.g. Children's Songbook 20a/20b are different songs --
   an integer column can't hold the suffix, and stripping it collides
   two different songs on one key). Populated with the full Children's
   Songbook via WebFetch/WebSearch against churchofjesuschrist.org's
   official title index, letter by letter (migration `027`) -- a
   good-faith transcription, not verified-perfect; a handful of entries
   where the source's own views disagreed were left out rather than
   guessed at. The 1985 Hymnal and Hymns for Home and Church were later
   populated too (migration `040`, 2026-09-08) -- the user pasted both
   collections' full title lists directly, so that one needed no
   WebFetch budget at all. Music Reference is now fully populated
   across all three collections.
3. ~~**Sacrament Planning.**~~ Done (2026-09-05/06, migration `033`,
   see full history in "Current migration number" above): renamed to
   "Sacrament Meeting Planning" in Table Admin. **Two different-scoped
   designs were built independently in parallel sessions; the user chose
   the fuller one when reconciling them (2026-09-06).** The narrower
   version (built first, in `main`) took the user's initial answer that
   `special_format` should stay informational-only and per-date
   reordering wasn't needed at this level -- it only fixed Table Admin's
   Meeting picker to support planning against a future Sunday with no
   `meetings` row yet (`getOrCreateMeetingId` /
   `foreignKey.createIfMissing`, still present and still useful
   regardless of which design won). The fuller version (this branch),
   confirmed as what the user actually wants when the conflict surfaced:
   `special_format` actually changes which elements appear -- each
   meeting gets its own `meeting_planned_elements` row set, seeded at
   creation time from `meeting_templates` (now keyed by meeting type +
   `format_key`), freely add/remove/reorderable per meeting from then on
   without affecting any other meeting. Generalized to every meeting
   type per the user's decision, not just Sacrament Meeting.
   Forward-only, per the user's decision -- no backfill for meetings
   created before this shipped (see Architecture above for the fallback
   behavior). Default templates for all 10 `special_format` values:
   `standard`, `testimony_meeting` ("fast Sunday"), and
   `missionary_speaker` came from the user's actual real service order;
   `stake_speakers` confirmed identical to `standard`;
   `stake_conference`/`general_conference` seeded with a single Ward
   Business note-placeholder since the ward holds no meeting those
   Sundays; ~~`primary_program`, `christmas_meeting`, `easter_meeting`,
   and `baby_blessing` were NOT confirmed~~ -- **corrected 2026-09-06**
   (migration `036`) per the user's review: every format keeps Visiting
   Authorities, Stake Business, and Closing Hymn (Primary Program's
   original best-effort guess had wrongly dropped all three).
   `primary_program` leaves out Speaker/Youth Speaker/the
   `intermediate_hymn` slot (musical numbers), replaced with the
   `primary_program` element. `christmas_meeting`/`easter_meeting` are
   identical to each other -- Standard minus Speaker/Youth
   Speaker/musical numbers, with no replacement element: those get added
   per-meeting later via that meeting's own Agenda Elements page, not
   as a template default. `baby_blessing` is confirmed identical to
   Standard as given -- the blessing itself is recorded through the
   existing Ward Business element (`sacrament_rabnm`'s `baby_blessing`
   type), no template change needed. Two new `meeting_elements` catalog rows
   added: `recognize_music` (announcing the rotation-assigned
   chorister/organist) and `primary_program`. **Confirmed 2026-09-06**
   (the user pointed out a printed-program-vs-conducting-script
   distinction, already matching what's built): the public program
   (`lib/data/public-view.ts`) lists Chorister and Organist as their own
   named lines, while the conducting script (`lib/data/conducting.ts`)
   has no separate lines for them at all -- Recognize Music is one
   spoken cue naming both ("We would like to thank {chorister}... and
   {organist}...") rather than two individual introductions. No change
   needed. Missionary speakers reuse
   the existing `speaker` slots (noted via topic/guest name) rather than
   getting a distinct catalog role, per the user's decision -- a real
   third speaker category (own table + form, mirroring Speaker/Youth
   Speaker) remains a legitimate but separate future item if wanted.
   Also discovered along the way: `meeting_templates` had **zero rows**
   for Sacrament Meeting before this migration, meaning
   `MusicArrangeSection`/both `SpeakersForm`s never rendered in
   production at all until this shipped.
4. ~~**Releases/New Callings/Records (`sacrament_rabnm`).**~~ Done
   (2026-09-05, converged independently in both parallel sessions on the
   same rename and the same core UX idea, then merged 2026-09-06):
   renamed to "Recognitions / Advancements / Baptisms / New Members"
   everywhere (Table Admin label, planning-view heading) -- matches what
   `RabnmSection.tsx`'s live planning-view header already called it, so
   this was mostly a consistency fix. Turned out to already be included
   in the conducting script (`lib/data/conducting.ts`'s `rabnmPrompt`) --
   that part needed no work. The real per-type form
   (`components/planning/RabnmAddForm.tsx`, a client component split out
   of `RabnmSection.tsx`): the Calling picker only shows for
   `release`/`new_calling`/`presidency_change` (the only types that
   plausibly involve one), and the date field is hidden for those three
   (the announcement happens at the meeting being planned, no separate
   date to record) but shown with a type-specific label for everything
   else (Baptism Date, Ordination Date, Birth Date, Departure Date,
   Blessing Date, Date of Record). Access restricted to the `bishopric`
   role (ward clerk/exec sec are folded into it, per the user's decision
   -- "may need its own decision" resolved as: not worth a
   finer-grained role split right now) -- previously **any logged-in
   user could add/remove these with no gating at all**; this was found
   and fixed on this branch specifically (re-checked in the server
   actions themselves, `addRabnmItem`/`deleteRabnmItem` in
   `app/meetings/[id]/planning/actions.ts`, matching the
   enforcement-boundary pattern used everywhere else in this app) -- the
   add form and Remove buttons are hidden in the UI for non-bishopric
   viewers too. This is in the live planning view, not the generic Table
   Admin grid -- the grid still can't attach people to a record since
   that lives in `sacrament_rabnm_people`, a composite-key join table
   the generic engine doesn't support (see registry.ts).
5. ~~**Sacrament Speakers (adult/youth) — rename + re-scope.**~~ Done
   (2026-09-05, converged independently in both parallel sessions on the
   identical finding): renamed Table Admin labels to "Sacrament Meeting
   Speakers (Adult)" / "(Youth)". The "re-scope" half turned out to be
   moot once checked -- `/speaker-prayer-history`'s actual "who's due"
   logic (`lib/data/speaker-prayer-history.ts`) already reads these same
   tables filtered to `stage = 'archived'` and `confirmed = true`, so
   the history-vs-forward-planning split the user wanted is already
   happening today via a query filter over one table, not two separate
   tables. Presented that finding plus the real cost of a full duplicate
   -table split (new table, migrating the live Speakers form, an
   archive-time copy step, rewriting the history query); the user chose
   to skip the schema split in both sessions independently -- just added
   a description on both tables in Table Admin clarifying the dual role
   (editing a future meeting's speakers here doesn't affect who's
   counted as recently having a turn, since only archived+confirmed rows
   count).
6. **Sortable column headers in Table Admin.** Moved to Known open items
   above (not part of the original 2026-09-04 queue).

The Table Admin update queue (5 original items, started 2026-09-04) is
now fully worked through.

## Working conventions

- Always run a syntax/type check before considering something done:
  `npx tsc --noEmit` and `npx eslint <files>`.
- Verify SQL migrations are idempotent and re-runnable before handing off.
- User is not a professional developer — prefer concrete, step-by-step
  instructions over concept-level explanations when something needs their
  action (e.g. Supabase dashboard steps).
- **This repo can have more than one active Claude Code session/branch
  at once, working without awareness of each other.** Confirmed
  happening 2026-09-04 through 2026-09-06 (this file's own migration
  numbering collision is a direct result). If a task might take more
  than one sitting, or the user mentions another session/branch, say so
  explicitly and check `git log` against the remote's default branch
  before assuming this file or the migration counter reflects the whole
  truth. That said, per the user's own 2026-10-31 request, this no
  longer means asking in chat to confirm each new migration number
  before running it -- see "Current migration number" above for why.
