import { redirect } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { getSessionUser } from "@/lib/supabase/get-session-user";
import { getActiveCallings } from "@/lib/data/callings";
import { submitReminder } from "@/app/submit/actions";
import { ReminderForm } from "@/components/reminders/ReminderForm";

/**
 * Reminder submission -- mirrors `/submit/announcement`'s own page-
 * gate/success/error pattern exactly (the user's own request, 2026-12-06:
 * "a form similar to the announcement form"). No feature gate -- any
 * verified (people-linked) account can submit either a Personal or a
 * Calling reminder, matching the open, self-serve intent of the
 * request. `getActiveCallings()` (lib/data/callings.ts, already used
 * by Calling Planning's own picker) feeds the "which calling" select.
 */
export default async function SubmitReminderPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  const { success, error } = await searchParams;
  const { user, profile } = await getSessionUser();
  if (!user) redirect("/login");

  const canSubmit = Boolean(profile?.isLinked);
  const callings = canSubmit ? await getActiveCallings() : [];

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col px-6 py-12 sm:px-8">
      <AppHeader tag="Submit Reminder" />

      <div className="mt-6">
        <Link href="/reminders" className="text-xs text-ink-muted hover:text-ink">
          &larr; My Reminders
        </Link>
      </div>

      <section className="mt-4">
        <h1 className="font-display text-2xl">Add a Reminder</h1>
        <p className="mt-2 text-sm text-ink-muted">
          A Personal reminder is only ever visible to you. A Calling reminder is visible to
          whoever currently holds that calling.
        </p>

        {!canSubmit ? (
          <p className="mt-4 text-sm text-ink-muted">An admin still needs to verify your account before you can add a reminder.</p>
        ) : (
          <>
            {success && (
              <p className="mt-4 rounded border border-rule bg-surface p-4 text-sm text-ink">Reminder saved.</p>
            )}
            {error && <p className="mt-4 text-sm text-danger">{error}</p>}

            <ReminderForm onSubmit={submitReminder} callings={callings.map((c) => ({ id: c.id, name: c.name }))} />
          </>
        )}
      </section>
    </main>
  );
}
