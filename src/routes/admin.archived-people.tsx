import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import type { ArchivedPerson } from "@/lib/data/archived-people-read";
import { PeopleAdminDenied, PeopleAdminPage, usePeopleAdminWrite } from "@/src/features/admin/people-admin-ui";
import { loadPeopleAdmin, peopleAdminQuery } from "@/src/features/admin/people-admin.queries";

export const Route = createFileRoute("/admin/archived-people")({
  loader: async ({ location, context }) => { await loadPeopleAdmin(context.queryClient, "archived", location.href); },
  component: ArchivedPeople,
});

function ArchivedPeople() {
  const { data } = useSuspenseQuery(peopleAdminQuery("archived"));
  return (
    <PeopleAdminPage title="Archived people">
      {data.status !== "ready" || data.tool !== "archived" ? <PeopleAdminDenied /> : data.people.length ? (
        <ul className="grid gap-2">{data.people.map((person) => <ArchivedRow key={person.id} person={person} />)}</ul>
      ) : <p>No archived people.</p>}
    </PeopleAdminPage>
  );
}

function ArchivedRow({ person }: { person: ArchivedPerson }) {
  const change = usePeopleAdminWrite();
  return (
    <li className="grid gap-2 rounded border border-rule bg-surface p-3">
      <p>{person.name} <span className="text-body text-ink-muted">Archived {formatAnnouncementDate(person.archived_at.slice(0, 10))}</span></p>
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={change.isPending} className="underline"
          onClick={() => change.mutate({ action: "restore", id: person.id })}>Restore</button>
        <button type="button" disabled={change.isPending} className="text-danger underline" onClick={() => {
          if (window.confirm(`Permanently delete ${person.name}? This cannot be undone.`)) change.mutate({ action: "delete", id: person.id });
        }}>Delete permanently</button>
      </div>
      {change.isError && <p role="alert" className="text-danger">{change.error.message}</p>}
    </li>
  );
}
