import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import { submitAnnouncement } from "@/app/submit/actions";
import { AnnouncementForm } from "@/components/submit/AnnouncementForm";

/**
 * Announcement submission -- moved behind login and calling-gated
 * 2026-09-09, same day and same reasoning as Agenda Item submission
 * (see app/submit/agenda-item/page.tsx and PROJECT_CONTEXT.md): the
 * user's own follow-up was "the same for submitting announcements by
 * moving it to the same location with the same gatekeeping." This
 * reverses the original, deliberate "anyone can submit, no login"
 * design from 2026-09-05 -- a real policy change, not a bug fix, per
 * the user's explicit instruction just now.
 *
 * **No longer tied to meeting attendance at all, 2026-11-29** -- the
 * user's own words, closing out a beta-testing audit of the
 * viewing/_template features: "submitting announcements can be its
 * own permission." `announcement_adding` is the single gate now;
 * attending a real collaborative meeting by calling (the original
 * "same gatekeeping" this page shared with Agenda Item submission)
 * no longer unlocks this on its own. Agenda Item submission itself is
 * unaffected -- that page's own per-meeting-type attendance check
 * wasn't part of this change.
 */
export default async function SubmitAnnouncementPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  const { success, error } = await searchParams;
  const { user, profile } = await getSessionUser();
  if (!user) redirect("/login");

  const canSubmit = hasFeature(profile, "announcement_adding");

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col px-6 py-12 sm:px-8">
      <AppHeader tag="Submit Announcement" />

      <section className="mt-10">
        <h1 className="font-display text-2xl">Submit an Announcement</h1>
        <p className="mt-2 text-sm text-ink-muted">
          It goes live right away. The Bishopric can remove it afterward if needed.
        </p>

        {!canSubmit ? (
          <p className="mt-4 text-sm text-ink-muted">
            Announcement submission requires the Submit an Announcement feature on your calling.
            Ask the Bishopric if you think this is wrong.
          </p>
        ) : (
          <>
            {success && (
              <p className="mt-4 rounded border border-rule bg-surface p-4 text-sm text-ink">
                Thanks. Your submission has been received.
              </p>
            )}
            {error && <p className="mt-4 text-sm text-danger">{error}</p>}

            <AnnouncementForm onSubmit={submitAnnouncement} />
          </>
        )}
      </section>
    </main>
  );
}
