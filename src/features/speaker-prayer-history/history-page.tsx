import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { HistoryListCard, speakerBucket } from "@/components/speaker-prayer-history/HistoryListCard";
import { changeAssignmentHistory, type HistoryChange } from "./history.functions";

import { historyQuery } from "./history.queries";
export const categories = {
  adults: { title: "Speakers (adults)", due: "speaker_adult", role: "speaker" },
  youth: { title: "Speakers (youth)", due: "speaker_youth", role: "speaker" },
  prayers: { title: "Prayers", due: "prayer", role: "prayer" },
} as const;

const fieldClass = "rounded border border-rule bg-paper px-2 py-2 text-base";

export function AssignmentHistory({ section }: { section: keyof typeof categories }) {
  const { data } = useSuspenseQuery(historyQuery);
  const client = useQueryClient();
  const change = useMutation({
    mutationFn: (input: HistoryChange) => changeAssignmentHistory({ data: input }),
    onMutate: async (input) => {
      if (input.action !== "due") return;
      await client.cancelQueries(historyQuery);
      const previous = client.getQueryData(historyQuery.queryKey);
      if (previous?.status !== "ready") return;
      const key = `${input.personId}::${input.category}`;
      const due = new Set(previous.due);
      if (input.checked) due.add(key);
      else due.delete(key);
      const optimistic = client.setQueryData<typeof previous>(historyQuery.queryKey, { ...previous, due: [...due] });
      return { previous, optimistic };
    },
    onSettled: async (result, error, _input, snapshot) => {
      if ((error || result?.error) && snapshot && client.getQueryData(historyQuery.queryKey) === snapshot.optimistic) {
        client.setQueryData(historyQuery.queryKey, snapshot.previous);
      }
      await client.invalidateQueries(historyQuery);
    },
  });

  const category = categories[section];
  const entries = data.status === "ready" ? data.entries.filter((entry) => {
    const speaker = entry.role === "Speaker" || entry.role === "Youth Speaker";
    if (category.role === "prayer") return !speaker;
    return speaker && speakerBucket(entry) === (section === "youth" ? "youth" : "adult");
  }) : [];
  return (
    <section className="grid gap-4">
      <Link to="/speaker-prayer-history" className="w-fit underline">Speaker and prayer history</Link>
      <h1 className="font-display text-display-l">{category.title}</h1>
      {data.status !== "ready" ? <p>Your account doesn’t have access to assignment history.</p>
        : (
          <>
            <HistoryListCard category={category.due} entries={entries} notesByPerson={new Map(data.notes)}
              noteKey={category.role === "prayer" ? "praying_note" : "speaking_note"} dueFlags={new Set(data.due)}
              renderDue={(personId, checked) => (
                <input type="checkbox" checked={checked} disabled={change.isPending} aria-label="Mark as due"
                  onChange={(event) => change.mutate({ action: "due", personId, category: category.due, checked: event.currentTarget.checked })} />
              )}
              renderRemove={(entryId) => (
                <button type="button" className="text-danger underline" disabled={change.isPending} onClick={() => {
                  if (window.confirm("Remove this history entry?")) change.mutate({ action: "remove", entryId });
                }}>Remove</button>
              )} />
            <form className="rounded border border-rule bg-surface p-3" onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const fields = new FormData(form);
              change.mutate({
                action: "add", role: category.role, personId: String(fields.get("person") ?? ""),
                date: String(fields.get("date") ?? ""), notes: String(fields.get("notes") ?? ""),
              }, { onSuccess: (result) => { if (result.success) form.reset(); } });
            }}>
              <fieldset className="flex flex-wrap items-end gap-3" disabled={change.isPending}>
                <legend className="font-display text-display-m">Log an assignment</legend>
                <label className="grid gap-1">Person
                  <select name="person" defaultValue="" required className={fieldClass}>
                    <option value="">Choose a person</option>
                    {data.people.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </label>
                <label className="grid gap-1">Date <input type="date" name="date" required className={fieldClass} /></label>
                <label className="grid gap-1">Notes <input name="notes" className={fieldClass} /></label>
                <button className="rounded bg-accent px-3 py-2 text-paper">Add assignment</button>
              </fieldset>
            </form>
            {(change.isError || change.data?.error) && <p role="alert">{change.data?.error ?? "Could not update assignment history."}</p>}
          </>
        )}
    </section>
  );
}
