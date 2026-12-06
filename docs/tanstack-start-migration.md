# TanStack Start migration

## Run the preview

Use Node 24 and npm 11.

```sh
npm ci
npm run test:start
npm run typecheck
npm run lint
```

The smoke test runs the built Start server against a local HTTP fixture. It verifies SSR, the anonymous announcements query, expiration filtering, session-aware response caching, sign-in page rendering, and the 404 status. It needs no Supabase account.

For a browser walkthrough, put the URL and anon key for a **test Supabase project** in `.env.local` using the names in `.env.example`, then run `npm run dev`. The preview serves `/`, `/login`, `/announcements/public`, `/calendar`, `/meetings/$id/public`, `/meetings/$id/conducting`, `/meetings/$id/planning` (agenda fields, speaker, publication, music, and teaching program edits), and the account request, confirmation, and password recovery routes. Set `APP_URL` to the preview origin and allow its callback URLs in the test project before trying email flows. Sign in with a test account, reload, open announcements, and sign out. Check that upcoming and undated announcements appear and expired announcements stay hidden.

## Framework boundaries

- The router factory creates a Query client per server request. The announcements loader warms the same query that the route reads after hydration. Route preload delegates freshness to Query, and the loader avoids serializing the list a second time.
- Supabase clients live in server-only files. The announcements request always uses the anon client and selects public fields. The session client uses request cookies. Sign-in and sign-out clear the browser query cache and reload router state.
- The app's session-aware documents use private, no-store responses. Announcements can be grouped and rendered independently of the framework or the session.
- Start filters expired announcements on read and runs cleanup and Ward Business placement from the daily schedule in `vercel.json`.

## Before switching production

The repository builds TanStack Start for both Node and Vercel. Use the following checks before promoting the first Start deployment.

1. **Database setup.** The checked-in history starts at migration 022. Rehearse against a test project with a schema-only copy of the existing Ward OS database, including its policies, functions, and triggers. Seed it with fictional ward data. Compare the installed schema with the migration files and apply only the missing migrations in order. The PostgreSQL fixtures in CI exercise individual workflows using their own schemas.
2. **Auth parity.** Verify access requests, email confirmation and callback routes, and password recovery. Prove cookies and redirects against real test Supabase accounts, including expired sessions and unverified members.
3. **Meetings and publication.** The public program is available in Start. Verify agenda structure, visiting authorities, announcement pulls, and archived Sacrament access on staging. Assert public program access for anonymous, early-preview and planner roles before and after the Mountain Time cutoff. Check cancelled and archived programs against both route behavior and database policies.
4. **Calendar and workspaces.** Verify the Start calendar against real verified and unverified test accounts. Preserve drafts, keyboard navigation, selection and scroll behavior in the existing Table and Virtual grids. Put shared read/write state in Query and keep unfinished form edits local until save.
5. **Scheduled work.** Verify youth scheduling and generation against staging data. Verify `/api/cron/sweep-announcements` with the Start deployment's `CRON_SECRET` and `SUPABASE_SERVICE_ROLE_KEY`. Keep one scheduler during rollout.
6. **Deployment.** Preview against test Supabase, check deep links and email URLs, and smoke-test the supported Vercel Start adapter. Switch the hosting entry point after route, permission and job parity. Keep the old deployment available for rollback.

Run `npm run test:vercel` to package the Start app with Nitro and run the generated Vercel function against a local fixture. The test checks the rendered announcements page, static assets, recovery cookie and password page, and the cron endpoint. Run `npm exec --no -- vite preview --mode vercel` with the test environment variables to serve the build locally.

For the hosted preview, set `SUPABASE_URL` and `SUPABASE_ANON_KEY` to the test project and `APP_URL` to the preview origin. Allow the preview's `/auth/callback` URL in that Supabase project. Use the test project's `SUPABASE_SERVICE_ROLE_KEY` for any job checks. Set `CRON_SECRET` for the job and the SMTP values from `.env.example` if you are testing reminder email. After the preview builds, verify sign-in, recovery, and one signed-in meeting edit before promoting it.

## Critical workflow checks

Run `npm run test:oracles` for logic checks and `npm run test:oracle-gaps` to see which changes those checks would miss. Run `npm run test:start` for the built-server fixtures.

| Workflow | Evidence | Still to verify |
| --- | --- | --- |
| Public meeting program | Publication windows, cancellation and archive priority, planner preview, teaching order, and hymn references | Live Supabase grants, early-preview eligibility against real rows, and browser views |
| Meeting permissions | All type and action combinations, including anonymous access | Each private route and write action uses the correct permission, including direct requests |
| Calendar and announcements | Visible month limits, verified-account isolation, recurrence expansion, grouping, expiry, and cron fixtures for authorization, rescheduling and retry | Public and private event sources against staging data, plus one deployed scheduler and live image cleanup |
| Youth activity scheduling | Wednesday ordinal, joint versus separate activities, and class display precedence | Rotation assignment lookup, generation retries, cancellations, and writes against Postgres |
| Reminders | Edit ownership, day/week/month lead times, archive and overdue display, and leap-day recurrence | All recurring patterns, request validation, and edit/archive behavior against real calling changes |
| Auth | Fixture tests for email link handling and cookies | Real sign-in, account verification, recovery, and session refresh against test Supabase |
| Conducting and private planning | Compiled Start fixture checks conducting permission, private responses, script rendering, and collaborative notes visibility | Live script refresh in a browser, edit and reorder flows, templates, and meeting transitions |
| Meeting reminder email | Start fixture checks the feature grant, meeting eligibility, draft assignments, BCC privacy, and mail server rejection. The recipient Oracle checks that an ineligible selection blocks delivery. | Test account email delivery through the deployed SMTP configuration |
| Admin and background jobs | The existing builds still compile | People and calling changes, data imports, role fixtures, job retries, and email delivery |

### Teaching program migration

Apply `122_atomic_teaching_program.sql` before deploying the editor. Start calls this database function for adding, removing, and reordering items. Reordering checks the order the planner started from so a stale edit can’t silently replace someone else’s work. The function requires an active Sacrament planning grant and refuses edits to archived meetings.

Run `psql -X -d <disposable-empty-database> -f tests/sql/teaching-program.sql` for the standalone PostgreSQL checks. The fixture rolls back. Validate the same paths with staging Supabase roles and policies before applying the migration to production.

## Cutover requirements

Start routes and server functions handle requests and navigation. Configure `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `APP_URL`, and the daily job settings in Vercel before running deployment checks.

Use TanStack Query or TanStack DB for app data synchronization. A Router loader may warm a Query, and the route reads the same Query key. Planning writes invalidate the affected meeting's Query keys. Teaching-program reorder updates the Query cache immediately and rolls back on failure. TanStack DB is an option for collections that need reactive local queries or coordinated optimistic writes. Keep Supabase as the persistence and authorization boundary.

Apply `123_atomic_recognition_planning.sql` before deploying changes to the Ward Business queue. Start uses this function to add, remove, place, and return queued items. The database keeps each queue item, its people, and its meeting assignment in step.

Apply `124_atomic_teaching_schedule.sql` before deploying the Start teaching planners. Each save checks the original rows before committing the full batch. The lesson views use the same class data as the planners.

Apply `125_atomic_ward_event_generation.sql` before deploying the Ward Events generator. Start uses this function to serialize generation and skip dates and titles already on record, including drafts.

Apply `126_atomic_youth_activity_edits.sql` before deploying the youth activity editors. Start uses it to commit Combined activities and class copies together. A class save checks that the displayed source is still current before changing it.

Apply `127_atomic_calling_announcement.sql` before deploying calling planning. Start uses it to place calling and release announcements, update the calling change, and clear meeting exclusions in one transaction. Run `psql -X -d <disposable-empty-database> -f tests/sql/calling-announcement.sql` to check permissions, rollback, and retries.

Apply `128_atomic_rotation_grid.sql` before deploying assignment rotations. The Start grid sends only edited assignments and checks for concurrent changes. Rotation pushes commit assignments and the next rotation position together. Run `psql -X -d <disposable-empty-database> -f tests/sql/rotation-grid.sql` to check the database behavior.

Apply `129_people_admin_writes.sql` before deploying the people admin tools. The database checks the merge grant, protects existing login links, and rejects stale calling edits as a batch. Run `psql -X -d <disposable-empty-database> -f tests/sql/people-admin.sql` to check those guarantees.

Apply `130_calling_feature_permissions.sql` before deploying the two calling permission editors. Both views save only changed grants. The database rejects ordinary member writes and keeps hidden grants outside checklist edits. Run `psql -X -d <disposable-empty-database> -f tests/sql/calling-grants.sql` to check the policies and batch behavior.

Apply `131_atomic_meeting_templates.sql` before deploying the agenda template editors. A meeting agenda stays separate from its reusable default until a planner saves it as that default. A Sacrament Meeting publish saves the agenda and the program for one format in the same transaction, with separate announcement blocks preserved. Run `psql -X -d <disposable-empty-database> -f tests/sql/meeting-templates.sql` to check isolation and rollback.

Apply `132_atomic_sacrament_format_and_visitors.sql` before deploying Sacrament meeting format changes and visiting authority edits. Format changes append missing agenda and program rows without overwriting existing assignments. The same PostgreSQL template fixture covers the format transaction and visitor eligibility.

Apply `133_atomic_sacrament_announcements.sql` before deploying Sacrament announcement blocks. Announcement writes and new agenda blocks sync eligible notices automatically. Removing an announcement excludes it from that meeting until a planner adds it again. Run `psql -X -d <disposable-empty-database> -f tests/sql/sacrament-announcements.sql` to check dates, recurring notices, block order, and archived meeting history.

Apply `134_collaborative_agenda_edits.sql` before deploying collaborative agenda carry-forward and reordering. Reordering checks the original list in the database and rolls back the Query cache if another planner got there first. Carry-forward keeps the source meeting intact and omits its discussion notes. Run `psql -X -d <disposable-empty-database> -f tests/sql/collaborative-agenda.sql` to check permissions, stale writes and retries.

Apply `135_collaborative_announcement_order.sql` before deploying collaborative announcement review. The list reads published, unexpired announcements for that meeting type. Reading the list does not write order rows. A planner's reorder saves as one database write and checks that the saved order is still current. Run `psql -X -d <disposable-empty-database> -f tests/sql/collaborative-announcement-order.sql` to check permissions, meeting scope, and stale edits.

Apply `136_ward_business_callings.sql` before deploying the Ward Business calling and release picker. Placement and return update the agenda and calling plan together. A return removes only the selected side, so its paired calling or release can stay on the agenda. Run `psql -X -d <disposable-empty-database> -f tests/sql/ward-business-callings.sql` to check authorization, stale selections, retries, and paired changes.

Apply `137_schedule_ready_calling_changes.sql` before switching the daily job. The existing cron route archives expired announcements and places eligible calling and release entries on the next open Sacrament Meeting. The two jobs report failures independently. Automatic placement respects exclusions for that meeting, preserves planning statuses, and can be retried. Run `psql -X -d <disposable-empty-database> -f tests/sql/scheduled-ward-business.sql` to check job access, retries, and weekly rollover.

The feedback widget uses the existing `feedback` table and screenshot bucket from migration 098. Apply `138_feedback_upload_cleanup.sql` so a failed report can remove the screenshot it just uploaded. Run `psql -X -d <disposable-empty-database> -f tests/sql/feedback-upload-cleanup.sql` to check that cleanup is scoped to the submitter and bucket.

Apply `139_collaborative_agenda_fields.sql` to enable assignment and note editing from collaborative meeting templates. Run `psql -X -d <disposable-empty-database> -f tests/sql/collaborative-agenda-fields.sql` to verify field scope, permissions, retries, and stale edits.

Apply `140_ward_business_section_order.sql` to enable reordering Ward Business sections in meeting planning. The saved order applies across meetings. Older settings that used a single recognition and advancement group expand into its current sections. Run `psql -X -d <disposable-empty-database> -f tests/sql/ward-business-section-order.sql` to check permissions, retries, and stale edits.

Apply `141_ward_business_item_order.sql` to reorder items within a meeting's Ward Business sections. Planning and conducting both read the order saved on the meeting items. Run `psql -X -d <disposable-empty-database> -f tests/sql/ward-business-item-order.sql` to check authorization, stale writes, and section boundaries.

Apply `142_youth_activity_scheduled_inserts.sql` before deploying the revised youth activity scheduler. The daily job generates combined activities, applies cancellations, and fills class placeholders. Route loads only read activity data. Run `psql -X -d <disposable-empty-database> -f tests/sql/scheduled-youth-activities.sql` to check permissions, retries, and existing activity coverage.

Apply `143_archive_completed_meetings.sql` for daily meeting maintenance. The job generates upcoming meetings, applies cancellation windows, and archives past meetings with recorded activity or a cancellation. The dashboard keeps the “No activity” badge through a read-only check. Run `psql -X -d <disposable-empty-database> -f tests/sql/archive-completed-meetings.sql` to check activity, access, retries, and the Mountain Time date boundary.

Apply `144_sacrament_agenda_note_patches.sql` before deploying partial Sacrament agenda note saves. An omitted field keeps its stored value, and a blank field clears only that field. Run `psql -X -d <disposable-empty-database> -f tests/sql/sacrament-agenda-note-patches.sql` to verify partial updates and rollback.

Apply `145_sacrament_agenda_role_patches.sql` before deploying the Sacrament agenda role editor. Role replacements save as one transaction and check that the assignments still match the ones read by the server. Run `psql -X -d <disposable-empty-database> -f tests/sql/sacrament-agenda-role-patches.sql` to verify retries, stale edits, and rollback.

Apply `146_apply_meeting_cancellations_on_insert.sql` so new meetings start cancelled when they fall inside a saved cancellation window. The database applies the same window priority as the daily job and preserves any cancellation supplied with the new meeting.

Apply `147_reminder_edit_revisions.sql` before deploying the reminder editor. An edit uses the revision loaded with the form. If another save or an admin update changes the reminder first, the editor keeps the draft and asks the user to reload.

Apply `148_sacrament_agenda_note_conflicts.sql` to check the original value of each edited agenda note field inside the save transaction. If another editor changed that field first, the draft stays open and the editor offers to reload.

Apply `149_announcement_image_cleanup.sql` before deploying the daily job. The database queues image cleanup when it archives an announcement. If storage is unavailable, the next run retries the deletion. Run `psql -X -d <disposable-empty-database> -f tests/sql/announcement-image-cleanup.sql` to check queue access and rollback.
