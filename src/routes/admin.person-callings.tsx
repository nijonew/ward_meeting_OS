import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { SearchableSelect } from "@/components/SearchableSelect";
import type { CallingOption } from "@/lib/data/calling-planning-shared";
import { recordCallingChange } from "@/src/features/admin/calling-checklist";
import { PeopleAdminDenied, PeopleAdminPage, usePeopleAdminWrite } from "@/src/features/admin/people-admin-ui";
import { loadPeopleAdmin, peopleAdminQuery } from "@/src/features/admin/people-admin.queries";
import type { CallingChange } from "@/src/features/admin/people-admin.shared";

export const Route = createFileRoute("/admin/person-callings")({
  validateSearch: (search: Record<string, unknown>): { person?: string } => ({
    person: typeof search.person === "string" ? search.person : undefined,
  }),
  loader: async ({ location, context }) => { await loadPeopleAdmin(context.queryClient, "callings", location.href); },
  component: PersonCallings,
});

function PersonCallings() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(peopleAdminQuery("callings"));
  const person = data.status === "ready" && data.tool === "callings" ? data.people.find(({ id }) => id === search.person) : null;

  return (
    <PeopleAdminPage title="Person callings">
      {data.status !== "ready" || data.tool !== "callings" ? <PeopleAdminDenied /> : (
        <>
          <form key={search.person ?? ""} className="flex items-end gap-2" onSubmit={(event) => {
            event.preventDefault();
            const id = new FormData(event.currentTarget).get("person");
            if (typeof id === "string") void navigate({ search: { person: id || undefined } });
          }}>
            <label className="grid gap-1">Person
              <SearchableSelect name="person" options={data.people} defaultValue={person?.id ?? ""} required
                placeholder="Choose a person" className="rounded border border-rule bg-paper p-2" />
            </label>
            <button type="submit" className="rounded border border-rule p-2">Show callings</button>
          </form>
          {person && <CallingChecklist key={person.id} person={person} callings={data.callings} />}
        </>
      )}
    </PeopleAdminPage>
  );
}

function CallingChecklist({ person, callings }: { person: { id: string; name: string }; callings: CallingOption[] }) {
  const save = usePeopleAdminWrite();
  const [edits, setEdits] = useState<Record<string, CallingChange>>({});

  function toggle(calling: CallingOption, checked: boolean) {
    setEdits((previous) => {
      const next = { ...previous };
      const edit = recordCallingChange(person.id, calling, checked, previous[calling.id]);
      if (edit) next[calling.id] = edit;
      else delete next[calling.id];
      return next;
    });
  }

  return (
    <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault();
      if (!save.isPending && Object.keys(edits).length) {
        save.mutate({ action: "callings", personId: person.id, changes: Object.values(edits) }, {
          onSuccess: () => setEdits({}),
        });
      }
    }}>
      <fieldset className="grid gap-2" disabled={save.isPending}>
        <legend className="mb-2 font-display text-display-m">{person.name}</legend>
        {callings.map((calling) => (
          <label key={calling.id} className="flex items-center gap-2 rounded border border-rule p-2">
            <input type="checkbox" checked={edits[calling.id]?.assign ?? (calling.current_holder_id === person.id)}
              onChange={(event) => toggle(calling, event.currentTarget.checked)} />
            <span>{calling.name}{!calling.active && <span className="text-ink-muted"> (inactive)</span>}</span>
            {calling.current_holder_id !== person.id && calling.current_holder_name && (
              <span className="ml-auto text-body text-ink-muted">Held by {calling.current_holder_name}</span>
            )}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={save.isPending || !Object.keys(edits).length}
        className="w-fit rounded bg-accent px-4 py-2 text-paper disabled:opacity-50">Save callings</button>
      {save.isError && <p role="alert" className="text-danger">{save.error.message}</p>}
      {save.isSuccess && <p role="status">Saved.</p>}
    </form>
  );
}
