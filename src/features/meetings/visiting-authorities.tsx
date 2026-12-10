import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { PersonOption } from "@/lib/data/people";
import type { VisitingAuthorityRow } from "@/lib/data/visiting-authorities";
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
      <VisitorForm meetingId={meetingId} eligible={eligible} />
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
  const trackedPerson = expected.personId && !eligible.some(({ id }) => id === expected.personId);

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
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Person
          <select name="person" defaultValue={expected.personId ?? ""} disabled={change.isPending}
            className="rounded border border-rule bg-surface px-2 py-2">
            <option value="">Choose a visiting authority</option>
            {trackedPerson && <option value={expected.personId ?? ""}>{row?.displayName || "Current visitor"}</option>}
            {eligible.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">Or enter a guest name
          <input name="guest" defaultValue={expected.guestName ?? ""} maxLength={200} disabled={change.isPending}
            className="rounded border border-rule bg-surface px-2 py-2" />
        </label>
      </div>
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
