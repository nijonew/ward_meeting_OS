import { redirect } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { getSessionUser } from "@/lib/supabase/get-session-user";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { formatAnnouncementDate } from "@/lib/data/announcements";
import {
  getMyReminders,
  getCallingsHeldByPerson,
  reminderDisplayStatus,
  formatReminderRecurrencePhrase,
  type ReminderWithCalling,
  type ReminderDisplayStatus,
} from "@/lib/data/reminders";
import { ArchiveReminderButton } from "@/components/reminders/ArchiveReminderButton";

const STATUS_LABEL: Record<ReminderDisplayStatus, string> = {
  overdue: "Overdue",
  due_soon: "Due soon",
  upcoming: "Upcoming",
  expired: "Expired",
  archived: "Archived",
};

const STATUS_CLASS: Record<ReminderDisplayStatus, string> = {
  overdue: "text-danger",
  due_soon: "text-accent",
  upcoming: "text-ink-muted",
  expired: "text-ink-muted/60",
  archived: "text-ink-muted/60",
};

// Overdue and due-soon surface first (both genuinely time-sensitive),
// then upcoming, with expired/archived at the bottom -- same spirit as
// every other "due"/"recent" list already in this app.
const STATUS_SORT_WEIGHT: Record<ReminderDisplayStatus, number> = {
  overdue: 0,
  due_soon: 1,
  upcoming: 2,
  expired: 3,
  archived: 4,
};

function ReminderRow({ reminder, today }: { reminder: ReminderWithCalling; today: string }) {
  const { nextOccurrence, displayStatus } = reminderDisplayStatus(reminder, today);
  const phrase = formatReminderRecurrencePhrase(reminder);

  return (
    <li className="rounded border border-rule bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-display text-base text-ink">{reminder.title}</p>
          {reminder.calling_name && <p className="text-xs text-ink-muted">{reminder.calling_name}</p>}
          {reminder.body && <p className="mt-1 text-sm text-ink-muted">{reminder.body}</p>}
          <p className="mt-2 text-xs text-ink-muted">
            {phrase ?? (reminder.due_date ? `Due ${formatAnnouncementDate(reminder.due_date)}` : "No due date set")}
            {nextOccurrence && (
              <>
                {" "}
                &middot; Next: {formatAnnouncementDate(nextOccurrence)}
              </>
            )}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1 whitespace-nowrap">
          <span className={`text-xs font-medium ${STATUS_CLASS[displayStatus]}`}>{STATUS_LABEL[displayStatus]}</span>
          <Link href={`/reminders/${reminder.id}/edit`} className="text-xs text-ink-muted underline hover:text-ink">
            Edit
          </Link>
          <ArchiveReminderButton id={reminder.id} archived={reminder.status === "archived"} />
        </div>
      </div>
    </li>
  );
}

function sortedReminders(rows: ReminderWithCalling[], today: string): ReminderWithCalling[] {
  return [...rows].sort((a, b) => {
    const aStatus = reminderDisplayStatus(a, today).displayStatus;
    const bStatus = reminderDisplayStatus(b, today).displayStatus;
    const weightDiff = STATUS_SORT_WEIGHT[aStatus] - STATUS_SORT_WEIGHT[bStatus];
    if (weightDiff !== 0) return weightDiff;
    const aNext = reminderDisplayStatus(a, today).nextOccurrence ?? "9999-99-99";
    const bNext = reminderDisplayStatus(b, today).nextOccurrence ?? "9999-99-99";
    return aNext.localeCompare(bNext);
  });
}

/**
 * My Reminders -- personal + calling, the user's own request,
 * 2026-12-06: "add reminder element(s) to be available on the landing
 * page. Personal reminders and calling reminders." Open to any
 * verified (people-linked) account -- see lib/data/reminders.ts's own
 * top comment for the full permissions model.
 */
export default async function RemindersPage() {
  const { user, profile } = await getSessionUser();
  if (!user) redirect("/login");

  if (!profile?.isLinked || !profile.personId) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col px-6 py-12 sm:px-8">
        <AppHeader tag="My Reminders" />
        <p className="mt-10 text-ink-muted">An admin still needs to verify your account before you can use reminders.</p>
      </main>
    );
  }

  const heldCallings = await getCallingsHeldByPerson(profile.personId);
  const { personal, byCalling } = await getMyReminders(profile.personId, heldCallings.map((c) => c.id));
  const today = getMountainTimeNow().dateIso;

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-6 py-12 sm:px-8">
      <AppHeader tag="My Reminders" />

      <div>
        <Link href="/" className="text-xs text-ink-muted hover:text-ink">
          &larr; Home
        </Link>
      </div>

      <section className="mt-2 flex items-center justify-between">
        <h1 className="rise-in font-display text-3xl leading-tight sm:text-4xl">My Reminders</h1>
        <Link
          href="/submit/reminder"
          className="rounded bg-accent px-4 py-2 text-xs font-medium text-paper transition-colors hover:bg-accent-deep"
        >
          + Add a Reminder
        </Link>
      </section>

      <section>
        <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">Personal</p>
        {personal.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">No personal reminders yet.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {sortedReminders(personal, today).map((r) => (
              <ReminderRow key={r.id} reminder={r} today={today} />
            ))}
          </ul>
        )}
      </section>

      <section>
        <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">By Calling</p>
        {byCalling.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">
            {heldCallings.length === 0
              ? "You don't currently hold a calling with any reminders."
              : "No reminders yet for the calling(s) you hold."}
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {sortedReminders(byCalling, today).map((r) => (
              <ReminderRow key={r.id} reminder={r} today={today} />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
