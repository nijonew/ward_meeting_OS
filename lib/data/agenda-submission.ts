export const AGENDA_TIME_OPTIONS = ["1-2 Minutes", "3-5 Minutes", "6+ Minutes"];

export function agendaSubmissionTitle(description: string): string {
  const oneLine = description.trim().replace(/\s+/g, " ");
  return oneLine.length > 80 ? `${oneLine.slice(0, 77)}...` : oneLine;
}

export function parseAgendaSubmission(form: FormData) {
  const description = String(form.get("description") ?? "").trim();
  if (!description) return { error: "Enter a description." } as const;

  const types = form.getAll("meeting_type").map(String);
  const dates = form.getAll("meeting_date").map(String);
  if (!types.length || types.length !== dates.length) return { error: "Choose a meeting and date." } as const;

  const targets = new Map<string, { slug: string; date: string }>();
  for (const [index, slug] of types.entries()) {
    const date = dates[index];
    const parsed = new Date(`${date}T00:00:00Z`);
    if (!slug || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      return { error: "Choose a meeting and valid date for each row." } as const;
    }
    targets.set(`${slug}:${date}`, { slug, date });
  }

  const time = String(form.get("time_needed") ?? "");
  return { description, time: AGENDA_TIME_OPTIONS.includes(time) ? time : null, targets: [...targets.values()] };
}
