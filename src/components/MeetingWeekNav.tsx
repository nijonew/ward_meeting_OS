import { Link } from "@tanstack/react-router";

function formatShortDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/**
 * Forward/backward arrows to the nearest earlier/later meeting of the
 * same type, by date. Links to the bare `/meetings/$id` route rather
 * than a specific tab, so it always lands wherever that OTHER
 * meeting's own state says to (that route redirects to Planning if
 * still open, or the read-only view otherwise) -- the same decision
 * this app already makes everywhere else a meeting is entered from,
 * not duplicated here.
 */
export function MeetingWeekNav({
  previous,
  next,
}: {
  previous: { id: string; date: string } | null;
  next: { id: string; date: string } | null;
}) {
  if (!previous && !next) return null;
  const buttonClass = "inline-flex items-center gap-1.5 rounded border border-rule bg-surface px-3 py-1.5 text-body text-ink-muted transition-colors hover:border-rule-strong hover:text-ink";
  const disabledClass = "inline-flex items-center gap-1.5 rounded border border-rule/40 px-3 py-1.5 text-body text-ink-muted/30";

  return (
    <div className="mt-4 flex items-center justify-between">
      {previous ? (
        <Link to="/meetings/$id" params={{ id: previous.id }} className={buttonClass}>
          &larr; {formatShortDate(previous.date)}
        </Link>
      ) : (
        <span className={disabledClass}>&larr;</span>
      )}
      {next ? (
        <Link to="/meetings/$id" params={{ id: next.id }} className={buttonClass}>
          {formatShortDate(next.date)} &rarr;
        </Link>
      ) : (
        <span className={disabledClass}>&rarr;</span>
      )}
    </div>
  );
}
