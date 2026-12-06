import { createClient } from "@/lib/supabase/server";
import { isAnnouncementExpired } from "@/lib/data/announcement-expiry";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { deleteStorageImageAtUrl } from "@/lib/storage/image-cleanup";
import { OTHER_VALUE } from "@/lib/data/announcement-constants";

/**
 * Archives any "published" announcement whose own date range has
 * ended -- lazy sweep on read (2026-10-18, the user's own question:
 * "can this automatically archive or delete announcements whose time
 * has passed?"), same pattern as every other automatic cleanup in
 * this app (`autoArchivePastMeetings`, `sweepMeetingCancellations`,
 * `autoGenerateUpcomingMeetings`) -- run on the way in, not on a
 * schedule, since this app has no cron infrastructure.
 *
 * "Time has passed" means `end_date`, or `start_date` when there's no
 * `end_date`, is strictly before today (Mountain Time -- matches
 * `isSacramentMeetingPubliclyVisible`'s own reasoning, since this
 * also governs when something disappears from a genuinely public
 * page, not an admin-only filter where a UTC day boundary wouldn't
 * much matter). Many real announcements legitimately have neither
 * date set (General Information, a standing Lesson note, etc.) --
 * those have nothing to compare against and are never touched.
 *
 * **Archives, never deletes** -- matches this app's own consistent
 * "shown, not destroyed" convention for every other automatic sweep
 * (Cancel, not Delete, for a meeting or activity; Archive, not
 * Delete, here). An admin can still delete one by hand from Manage
 * Announcements or Table Admin if they actually want it gone for
 * good; this sweep only ever moves a `published` row to `archived`
 * (already the exact status that excludes it from the public page
 * and the admin inbox's live list) -- a `pending` row that was never
 * reviewed, or one already `archived`, is left alone, so this can
 * never surface something that was never published or re-touch a
 * status an admin already set deliberately.
 *
 * **Also checks the time of day, not just the date, 2026-10-25** (the
 * user's own report: "there is an event that happened earlier today
 * that is still showing up... I would love for that to auto archive
 * after the stated end time"). Before this, "today" was treated as a
 * single all-day unit -- an event ending at 10 AM stayed visible
 * until midnight, since its own date hadn't changed yet. The
 * "effective" cutoff date/time is `end_date ?? start_date` /
 * `end_time ?? start_time` (the same fallback pairing already used
 * for the date, so an announcement with only a start time still gets
 * a real cutoff rather than needing an end time specifically) -- one
 * whose effective date is today but has no time at all set still
 * stays visible the whole day, same as before this change; only one
 * with an actual time on today's date can lapse before midnight. Done
 * as a plain JS comparison over a small fetched candidate set rather
 * than contorting this into one PostgREST filter string -- this table
 * is small (a ward's worth of announcements), so fetching every
 * published row to filter in memory costs nothing real.
 *
 * **Also deletes the Storage image (if any) once an announcement
 * archives, 2026-11-01** (migration 099, the user's own question
 * right after the Feedback Widget's own screenshot feature shipped:
 * "if we allow images with announcements can they auto delete when
 * the announcement is archived to help with storage limits?") -- this
 * project is on Supabase's free plan (1 GB Storage total), and an
 * announcement's image has no real reason to survive once the
 * announcement itself is no longer current. The file is removed and
 * `image_url` nulled in the same pass an announcement lapses -- never
 * for one an admin archived by hand for some other reason, since this
 * sweep only ever touches rows it itself just flipped to `archived`.
 *
 * **Bug found and fixed 2026-11-04: a recurring announcement with no
 * end date (migration 083's own "ongoing" meaning -- "Weekly on
 * Sundays, starting September 6," no defined end) got archived the
 * very first time this sweep ran after its own `start_date` passed,**
 * the user's own report: "I have an announcement that should be
 * showing up that isn't." This function never looked at `recurrence`
 * at all -- `effectiveDate = end_date ?? start_date` falls back to
 * `start_date` whenever `end_date` is null, which is correct for a
 * genuine one-time event with only a start date (a one-day item), but
 * wrong for a recurring series left deliberately open-ended: its
 * `start_date` is virtually always in the past by the time anyone's
 * looking, so it would archive within a day or so of being submitted,
 * recurrence or not. A recurring row with `end_date` actually SET
 * (a series with a real, defined end) is unaffected -- it still
 * archives correctly once that real end date passes.
 *
 * **Takes an optional client override, 2026-11-08** -- every call site
 * before this ran as whoever happened to be viewing the page that
 * triggered it (often a logged-out visitor on `/announcements/public`,
 * which is itself a real, un-investigated reason a stale announcement
 * might never have actually archived -- an anon UPDATE on this table
 * has no tracked, documented RLS policy backing it either way). The
 * new daily cron sweep (`app/api/cron/sweep-announcements`) has no
 * session or cookies at all to build an anon client from, so it passes
 * a service-role client instead (`lib/supabase/service-role.ts`),
 * which bypasses RLS entirely and is guaranteed to succeed regardless.
 * Every existing call site is unaffected -- omitting the argument still
 * builds the usual cookie-based anon client exactly as before.
 */
export async function sweepPastAnnouncements(client?: Awaited<ReturnType<typeof createClient>>): Promise<void> {
  const supabase = client ?? (await createClient());
  const now = getMountainTimeNow();

  const { data } = await supabase
    .from("announcements")
    .select("id, start_date, start_time, end_date, end_time, image_url, recurrence")
    .eq("status", "published");

  const lapsed = (data ?? []).filter((announcement) => isAnnouncementExpired(announcement, now));

  if (lapsed.length === 0) return;

  await Promise.all(lapsed.map((a) => deleteStorageImageAtUrl(supabase, a.image_url as string | null)));
  const { error } = await supabase
    .from("announcements")
    .update({ status: "archived", image_url: null })
    .in(
      "id",
      lapsed.map((a) => a.id as string)
    );
  // This update's own error was never checked before 2026-11-08 -- a
  // real block (e.g. an undocumented RLS policy restricting UPDATEs on
  // this table, this app's own most-repeated bug class) would have
  // failed completely silently, leaving a lapsed announcement showing
  // as "published" everywhere forever with no sign anything was
  // wrong. Surfaced here rather than swallowed, matching every other
  // lazy sweep's own error-logging convention in this app.
  if (error) console.error("sweepPastAnnouncements: archive update failed:", error.message);
}

export * from "@/lib/data/announcement-schedule";

export interface AnnouncementRecord extends ParsedAnnouncementFields {
  id: string;
  status: string;
  image_url: string | null;
}

/**
 * One announcement's full editable row, for the new form-based editor
 * (`app/announcements/[id]/edit/page.tsx`, 2026-11-14) -- every field
 * `AnnouncementForm` can pre-fill, plus `status` and `image_url` (not
 * part of `ParsedAnnouncementFields` since neither is read from the
 * submit form itself: `status` is always "published" on a brand-new
 * submission, and the image is a Storage upload, not a plain field).
 */
export async function getAnnouncementById(id: string): Promise<AnnouncementRecord | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("announcements")
    .select(
      "id, title, body, organization, announcement_type, audience, where_announced, start_date, start_time, end_date, end_time, location, link_url, image_url, recurrence, recurrence_day_of_week, recurrence_nth_occurrence, recurrence_day_of_month, status"
    )
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  return data as AnnouncementRecord;
}

export interface ParsedAnnouncementFields {
  title: string;
  body: string;
  organization: string;
  announcement_type: string;
  audience: string;
  where_announced: string;
  start_date: string | null;
  start_time: string | null;
  end_date: string | null;
  end_time: string | null;
  location: string | null;
  link_url: string | null;
  recurrence: string | null;
  recurrence_day_of_week: number | null;
  recurrence_nth_occurrence: number | null;
  recurrence_day_of_month: number | null;
}

/** For the form's two "Other" radio questions (organization, type): the
 *  free-text box submitted alongside the radio replaces the literal
 *  "Other" value, so the saved row shows the real answer instead of a
 *  dead-end label. Falls back to "Other" only if the box was left
 *  blank. */
function resolveOtherRadio(rawValue: string, otherText: string): string {
  return rawValue === OTHER_VALUE ? otherText.trim() || OTHER_VALUE : rawValue;
}

/**
 * The field-parsing/validation half of submitting OR editing an
 * announcement, shared between `submitAnnouncement`
 * (`app/submit/actions.ts`) and `updateAnnouncement`
 * (`app/announcements/actions.ts`, 2026-11-14's new form-based editor --
 * the user's own request: "a way to edit announcements by using a form
 * like the entry form, rather than just the table"). Extracted here,
 * rather than left duplicated in both Server Action files, so the two
 * entry points can never quietly drift apart on how a field gets
 * read/validated. Image upload is deliberately NOT handled here -- it
 * needs Supabase Storage access and a real decision about what to do
 * with an announcement's EXISTING image on edit (keep it unless a new
 * file is chosen), which differs enough between create and edit that
 * each caller still does its own.
 */
export function parseAnnouncementFormData(formData: FormData): ParsedAnnouncementFields | { error: string } {
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const organization = resolveOtherRadio(
    String(formData.get("organization") ?? "").trim(),
    String(formData.get("organization_other") ?? "")
  );
  const announcementType = resolveOtherRadio(
    String(formData.get("announcement_type") ?? "").trim(),
    String(formData.get("announcement_type_other") ?? "")
  );
  const audience = formData.getAll("audience").map(String).filter(Boolean).join(", ");
  const whereAnnounced = formData.getAll("where_announced").map(String).filter(Boolean).join(", ");
  const startDate = String(formData.get("start_date") ?? "").trim() || null;
  const startTime = String(formData.get("start_time") ?? "").trim() || null;
  const endDate = String(formData.get("end_date") ?? "").trim() || null;
  const endTime = String(formData.get("end_time") ?? "").trim() || null;
  const location = String(formData.get("location") ?? "").trim() || null;
  const linkUrl = String(formData.get("link_url") ?? "").trim() || null;

  if (!title || !body || !organization || !announcementType || !audience || !whereAnnounced) {
    return { error: "Organization, audience, where to announce, type, title, and description are required." };
  }

  // RecurrenceToggle's checkbox has a hidden "" fallback before it in
  // the DOM (so unchecking it still submits something) -- getAll's
  // LAST entry is the real submitted state, matching how every other
  // hidden-fallback checkbox in this app is read.
  const isRecurringValues = formData.getAll("is_recurring");
  const isRecurring = isRecurringValues[isRecurringValues.length - 1] === "on";
  const recurrence = isRecurring ? String(formData.get("recurrence") ?? "").trim() || null : null;
  const recurrenceDayOfWeek =
    isRecurring && (recurrence === "weekly" || recurrence === "monthly_nth_weekday")
      ? Number(formData.get("recurrence_day_of_week") ?? 0)
      : null;
  const recurrenceNthOccurrence =
    isRecurring && recurrence === "monthly_nth_weekday" ? Number(formData.get("recurrence_nth_occurrence") ?? 1) : null;
  const recurrenceDayOfMonth =
    isRecurring && recurrence === "monthly_date" ? Number(formData.get("recurrence_day_of_month") ?? 1) : null;

  return {
    title,
    body,
    organization,
    announcement_type: announcementType,
    audience,
    where_announced: whereAnnounced,
    start_date: startDate,
    start_time: startTime,
    end_date: endDate,
    end_time: endTime,
    location,
    link_url: linkUrl,
    recurrence,
    recurrence_day_of_week: recurrenceDayOfWeek,
    recurrence_nth_occurrence: recurrenceNthOccurrence,
    recurrence_day_of_month: recurrenceDayOfMonth,
  };
}
