import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { readCollaborativeFields } from "./collaborative-fields.server";
import { saveCollaborativeAgendaField } from "./collaborative.functions";
import { meetingKey } from "./meeting.queries";

export function CollaborativeFields({ id, agenda, planning }: {
  id: string;
  agenda: Awaited<ReturnType<typeof readCollaborativeFields>>;
  planning: boolean;
}) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: async (data: Parameters<typeof saveCollaborativeAgendaField>[0]["data"]) => {
      const result = await saveCollaborativeAgendaField({ data });
      if (result.error) throw new Error(result.error);
    },
    onSettled: () => client.invalidateQueries({ queryKey: meetingKey(id) }),
  });
  const canEdit = planning && agenda.canEdit;
  const fields = canEdit ? agenda.fields : agenda.fields.filter(({ name, text }) => name || text);
  if (!fields.length) return null;

  return (
    <section className="grid gap-2">
      <h2 className="font-display text-display-m">Agenda assignments and notes</h2>
      {fields.map(({ key, label, kind, personId, name, text }) => canEdit ? (
        <form key={JSON.stringify([key, personId, text])} className="grid gap-2 rounded border border-rule bg-surface p-3"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const value = { personId: String(form.get("person") ?? "") || null, text: String(form.get("text") ?? "").trim() || null };
            save.mutate({ meetingId: id, key, expected: { personId, text }, value });
          }}>
          <fieldset className="grid gap-2">
            <legend className="font-semibold">{label}</legend>
            {kind !== "free_text" && (
              <label className="grid gap-1 text-sm">Assigned person
                <select name="person" defaultValue={personId ?? ""} className="rounded border border-rule bg-surface px-2 py-2">
                  <option value="">Unassigned</option>
                  {personId && !agenda.people.some(({ id }) => id === personId) &&
                    <option value={personId}>{name ?? "Current assignment"}</option>}
                  {agenda.people.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            )}
            {kind !== "person_role" && (
              <label className="grid gap-1 text-sm">Notes
                <textarea name="text" defaultValue={text ?? ""} maxLength={10000} rows={2}
                  className="rounded border border-rule bg-surface px-2 py-2" />
              </label>
            )}
          </fieldset>
          <button type="submit" disabled={save.isPending} className="justify-self-start underline">Save {label.toLowerCase()}</button>
          {save.variables?.key === key && save.isError && <p role="alert">{save.error.message}</p>}
        </form>
      ) : (
        <div key={key}>
          <h3 className="font-semibold">{label}</h3>
          {name && <p>{name}</p>}
          {text && <p className="whitespace-pre-wrap">{text}</p>}
        </div>
      ))}
    </section>
  );
}
