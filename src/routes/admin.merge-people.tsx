import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { SearchableSelect } from "@/components/SearchableSelect";
import type { PersonMergeDetail } from "@/lib/data/merge-people-read";
import { PeopleAdminDenied, PeopleAdminPage, usePeopleAdminWrite } from "@/src/features/admin/people-admin-ui";
import { loadPeopleAdmin, mergeComparisonQuery, peopleAdminQuery } from "@/src/features/admin/people-admin.queries";

export const Route = createFileRoute("/admin/merge-people")({
  validateSearch: (search: Record<string, unknown>) => {
    const id = (value: unknown) => typeof value === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value) ? value : undefined;
    return { keep: id(search.keep), remove: id(search.remove) };
  },
  loaderDeps: ({ search }) => search,
  loader: async ({ location, context, deps: { keep, remove } }) => {
    const data = await loadPeopleAdmin(context.queryClient, "merge", location.href);
    if (data.status === "ready" && keep && remove && keep !== remove) {
      await context.queryClient.fetchQuery(mergeComparisonQuery(keep, remove));
    }
  },
  component: MergePeople,
});

function MergePeople() {
  const { data } = useSuspenseQuery(peopleAdminQuery("merge"));
  const navigate = Route.useNavigate();
  const { keep, remove } = Route.useSearch();

  return (
    <PeopleAdminPage title="Merge duplicate people">
      {data.status !== "ready" || data.tool !== "merge" ? <PeopleAdminDenied /> : (
        <>
          <form key={`${keep}:${remove}`} className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void navigate({ search: {
              keep: String(form.get("keep") || "") || undefined, remove: String(form.get("remove") || "") || undefined,
            } });
          }}>
            {([["keep", "Person to keep", keep], ["remove", "Person to delete", remove]] as const).map(([name, label, value]) => (
              <label className="grid gap-1" key={name}>{label}
                <SearchableSelect name={name} options={data.people.map((p) => ({ id: p.id, name: p.archived ? `${p.name} (archived)` : p.name }))}
                  defaultValue={value ?? ""} placeholder="Choose a person" required className="rounded border border-rule bg-paper p-2" />
              </label>
            ))}
            <button type="submit" className="rounded border border-rule p-2">Compare</button>
          </form>
          {keep && keep === remove && <p role="alert" className="text-danger">Choose two different people.</p>}
          {keep && remove && keep !== remove && <ComparePeople key={`${keep}:${remove}`} keepId={keep} removeId={remove} />}
        </>
      )}
    </PeopleAdminPage>
  );
}

function PersonDetail({ label, person }: { label: string; person: PersonMergeDetail }) {
  const fields = [
    ["Gender", person.gender], ["Age group", person.ageGroup], ["Attendance", person.attendanceStatus],
    ["Active", person.active ? "Yes" : "No"], ["Archived", person.archived ? "Yes" : "No"], ["Linked login", person.hasLogin ? "Yes" : "No"],
  ];
  return (
    <section className="rounded border border-rule bg-surface p-4">
      <h2 className="font-display text-display-s">{label} {person.name}</h2>
      <dl className="mt-2 grid grid-cols-2 gap-1 text-body">
        {fields.map(([name, value]) => (
          <div key={name} className="contents"><dt>{name}</dt><dd>{value ?? "Unset"}</dd></div>
        ))}
      </dl>
    </section>
  );
}

function ComparePeople({ keepId, removeId }: { keepId: string; removeId: string }) {
  const { data } = useSuspenseQuery(mergeComparisonQuery(keepId, removeId));
  const merge = usePeopleAdminWrite();
  if (merge.isSuccess) return <p role="status">People merged.</p>;
  if (data.status !== "ready") return <PeopleAdminDenied />;
  const { keep, remove } = data;
  if (!keep || !remove) return <p>One of the selected people is no longer available.</p>;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <PersonDetail label="Keep" person={keep} />
        <PersonDetail label="Delete" person={remove} />
      </div>
      <p>References to {remove.name} will move to {keep.name}. The fields on {keep.name} will be kept as shown.</p>
      {remove.hasLogin && <p className="text-danger">{remove.name}’s login will need to be linked again.</p>}
      {remove.references.length > 0 && <ul className="grid gap-1 text-body">
        {remove.references.map(({ table, column, count }) => (
          <li key={`${table}.${column}`}>{table}.{column} <span className="text-ink-muted">({count})</span></li>
        ))}
      </ul>}
      <button type="button" disabled={merge.isPending} className="w-fit rounded border border-danger px-3 py-2 text-danger" onClick={() => {
        if (window.confirm(`Merge ${remove.name} into ${keep.name} and permanently delete ${remove.name}?`)) {
          merge.mutate({ action: "merge", keepId, removeId });
        }
      }}>Merge and delete duplicate</button>
      {merge.isError && <p role="alert" className="text-danger">{merge.error.message}</p>}
    </>
  );
}
