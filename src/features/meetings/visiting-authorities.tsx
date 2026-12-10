import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { PersonOption } from "@/lib/data/people";
import type { VisitingAuthorityRow } from "@/lib/data/visiting-authorities";
import { PersonOrGuestField } from "@/components/planning/PersonOrGuestField";
import { meetingKey } from "./meeting.queries";
import { changeSacramentVisitor } from "./planning.functions";

export function VisitingAuthorities({ meetingId, rows, eligible }: {
  meetingId: string; rows: VisitingAuthorityRow[]; eligible: PersonOption[];
}) {
  return (
    <section className="grid gap-3">
      <h2 className="font-display text-display-m">Visiting authorities</h2>
      {rows.map((row) => (
        <VisitorForm key={`${row.id}:${row.personId}:${row.guestName}`}
          meetingId={meetingId} row={row} eligible={eligible} />
      ))}
      {/* Keyed on the row count: the field holds its value in React state,
          which `form.reset()` can't clear, so the add row is remounted once
          an add succeeds and the list grows. */}
      <VisitorForm key={`add-${rows.length}`} meetingId={meetingId} eligible={eligible} />
    </section>
  );
}

function VisitorForm({ meetingId, row, eligible }: {
  meetingId: string; row?: VisitingAuthorityRow; eligible: PersonOption[];
}) {
  const client = useQueryClient();
  const change = useMutation({
    mutationFn: async (edit: Parameters<typeof changeSacramentVisitor>[0]["data"]["edit"]) => {
      const result = await changeSacramentVisitor({ data: { id: meetingId, edit } });
      if (result.error) throw new Error(result.error);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: meetingKey(meetingId) }),
  });
  const expected = { personId: row?.personId || null, guestName: row?.guestName || null };

  return (
    <form className="grid gap-2 border-t border-rule pt-3" onSubmit={(event) => {
      event.preventDefault();
      if (change.isPending) return;
      const form = event.currentTarget;
      const fields = new FormData(form);
      const value = {
        personId: String(fields.get("person") || "") || null,
        guestName: String(fields.get("guest") || "").trim() || null,
      };
      change.mutate(row ? { action: "edit", visitorId: row.id, expected, value } : { action: "add", value }, {
        onSuccess: () => { if (!row) form.reset(); },
      });
    }}>
      {/* One field instead of a picker plus a separate "Or enter a guest
          name" box, matching the speakers and Chorister/Organist. It still
          submits the same `person`/`guest` field names, so this form's own
          handler is unchanged. */}
      <PersonOrGuestField srOnlyLabel label="Visiting authority" personField="person" guestField="guest"
        personValue={expected.personId ?? ""} guestValue={expected.guestName ?? ""} people={eligible} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={change.isPending} className="rounded border border-rule p-2">
          {row ? "Save visitor" : "Add visitor"}
        </button>
        {row && <button type="button" disabled={change.isPending} className="text-danger underline" onClick={() =>
          change.mutate({ action: "remove", visitorId: row.id, expected })}>Remove visitor</button>}
      </div>
      {change.isError && <p role="alert" className="text-danger">{change.error.message}</p>}
      {change.isSuccess && change.variables?.action !== "remove" && <p role="status">Visitor saved.</p>}
    </form>
  );
}
