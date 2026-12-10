import { PersonOrGuestField } from "@/components/planning/PersonOrGuestField";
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
      {fields.map(({ key, label, kind, personId, guestName, name, text }) => canEdit ? (
        <form key={JSON.stringify([key, personId, guestName, text])} className="grid gap-2 rounded border border-rule bg-surface p-3"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const value = {
              personId: String(form.get("person") ?? "") || null,
              text: String(form.get("text") ?? "").trim() || null,
              guestName: String(form.get("guest") ?? "").trim() || null,
            };
            save.mutate({ meetingId: id, key, expected: { personId, text, guestName }, value });
          }}>
          <fieldset className="grid gap-2">
            <legend className="font-body text-mono-label uppercase text-ink-muted">{label}</legend>
            {/* person_role only: a person_and_text element stores its person in
                meeting_element_notes, which has no guest column (migration 148
                added one to bishopric_assignments only). */}
            {kind !== "free_text" && (
              <PersonOrGuestField label="Assigned person" personField="person"
                guestField={kind === "person_role" ? "guest" : undefined}
                personValue={personId ?? ""} guestValue={guestName ?? ""} people={agenda.people} />
            )}
            {kind !== "person_role" && (
              <label className="grid gap-1 text-body">Notes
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
          <h3 className="font-display text-display-s">{label}</h3>
          {name && <p>{name}</p>}
          {text && <p className="whitespace-pre-wrap">{text}</p>}
        </div>
      ))}
    </section>
  );
}
