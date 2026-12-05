import { redirect } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { getSessionUser } from "@/lib/supabase/get-session-user";
import { getActiveCallings } from "@/lib/data/callings";
import { getReminderById, getCallingsHeldByPerson, canManageReminder } from "@/lib/data/reminders";
import { updateReminder } from "@/app/reminders/actions";
import { ReminderForm } from "@/components/reminders/ReminderForm";

/**
 * Edit an existing reminder -- mirrors
 * `app/announcements/[id]/edit/page.tsx`'s own exact shape (fetch by
 * id, gate, render the same form pre-filled, `mode="edit"`), per this
 * feature's own "a form similar to the announcement form" request.
 * Gated on `canManageReminder` (its own personal owner, or -- for a
 * calling reminder -- whoever created it or currently holds that
 * calling), not a feature -- same open permissions model as creating
 * one in the first place.
 */
export default async function EditReminderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  const { id } = await params;
  const { success, error } = await searchParams;
  const { user, profile } = await getSessionUser();
  if (!user) redirect("/login");

  const reminder = await getReminderById(id);
  if (!reminder) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col px-6 py-12 sm:px-8">
        <AppHeader tag="Edit Reminder" />
        <p className="mt-10 text-ink-muted">That reminder no longer exists.</p>
        <Link href="/reminders" className="mt-4 text-sm text-ink-muted hover:text-ink">
          &larr; My Reminders
        </Link>
      </main>
    );
  }

  const heldCallingIds = profile?.personId ? (await getCallingsHeldByPerson(profile.personId)).map((c) => c.id) : [];
  const canManage = Boolean(profile?.personId) && canManageReminder(reminder, profile!.personId!, heldCallingIds);

  if (!canManage) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col px-6 py-12 sm:px-8">
        <AppHeader tag="Edit Reminder" />
        <p className="mt-10 text-ink-muted">You don&rsquo;t have access to edit this reminder.</p>
        <Link href="/reminders" className="mt-4 text-sm text-ink-muted hover:text-ink">
          &larr; My Reminders
        </Link>
      </main>
    );
  }

  const callings = await getActiveCallings();

  const save = async (formData: FormData) => {
    "use server";
    const result = await updateReminder(id, formData);
    if ("error" in result) {
      redirect(`/reminders/${id}/edit?error=${encodeURIComponent(result.error)}`);
    }
    redirect(`/reminders/${id}/edit?success=1`);
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col px-6 py-12 sm:px-8">
      <AppHeader tag="Edit Reminder" />

      <Link href="/reminders" className="mt-6 text-xs text-ink-muted hover:text-ink">
        &larr; My Reminders
      </Link>

      <section className="mt-4">
        <h1 className="rise-in font-display text-2xl leading-tight">{reminder.title}</h1>

        {success && <p className="mt-4 rounded border border-rule bg-surface p-4 text-sm text-ink">Saved.</p>}
        {error && <p className="mt-4 text-sm text-danger">{error}</p>}

        <ReminderForm
          onSubmit={save}
          callings={callings.map((c) => ({ id: c.id, name: c.name }))}
          initial={{
            title: reminder.title,
            body: reminder.body,
            scope: reminder.scope,
            calling_id: reminder.calling_id,
            is_recurring: reminder.is_recurring,
            due_date: reminder.due_date,
            start_date: reminder.start_date,
            expiration_date: reminder.expiration_date,
            recurrence_type: reminder.recurrence_type,
            recurrence_interval_weeks: reminder.recurrence_interval_weeks,
            recurrence_days_of_week: reminder.recurrence_days_of_week,
            recurrence_nth_occurrence: reminder.recurrence_nth_occurrence,
            recurrence_day_of_week: reminder.recurrence_day_of_week,
            recurrence_day_of_month: reminder.recurrence_day_of_month,
            recurrence_month: reminder.recurrence_month,
            lead_time_value: reminder.lead_time_value,
            lead_time_unit: reminder.lead_time_unit,
            status: reminder.status,
          }}
          mode="edit"
        />
      </section>
    </main>
  );
}
