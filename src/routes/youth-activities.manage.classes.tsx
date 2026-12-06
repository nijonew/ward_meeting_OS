import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, redirect, useNavigate } from "@tanstack/react-router";
import { ClassActivityGridForm } from "@/components/youth-activities/ClassActivityGridForm";
import { ACTIVITY_CLASSES } from "@/lib/data/class-activities-shared";
import { changeClassActivityPlan, classActivitySearch, getClassActivityPlan } from "@/src/features/youth-activities/youth-activities.functions";

function classQuery(search: ReturnType<typeof classActivitySearch>) {
  return queryOptions({
    queryKey: ["class-activity-page", search],
    queryFn: () => getClassActivityPlan({ data: search }),
  });
}

export const Route = createFileRoute("/youth-activities/manage/classes")({
  validateSearch: classActivitySearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ deps, context }) => {
    const query = classQuery(deps);
    const data = await context.queryClient.fetchQuery({ ...query, queryFn: () => getClassActivityPlan({ data: { ...deps, prepare: true } }) });
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { error: undefined } });
    if (data.status === "missing") throw notFound();
    if (data.status === "ready") context.queryClient.setQueryData(["class-activity-grid", deps.class, data.through], data.rows);
  },
  component: ClassActivities,
});

function ClassActivities() {
  const search = Route.useSearch();
  const { data } = useSuspenseQuery(classQuery(search));
  const navigate = useNavigate({ from: Route.fullPath });
  const client = useQueryClient();
  const className = search.class;

  async function change(form: FormData) {
    form.set("activity_class", className ?? "");
    try {
      const result = await changeClassActivityPlan({ data: form });
      if (result.success) {
        await Promise.all([["class-activity-page"], ["class-activity-grid"], ["youth-activities"], ["youth-activity-view"], ["calendar"], ["scheduled-events"]]
          .map((queryKey) => client.invalidateQueries({ queryKey })));
      }
      return result;
    } catch {
      return { error: "Could not save class activities." };
    }
  }

  return (
    <section className="grid gap-4">
      {className ? <Link to="/youth-activities/manage/classes" search={{ class: undefined, through: search.through }} className="w-fit underline">Class activities</Link>
        : <Link to="/youth-activities/manage" className="w-fit underline">Manage youth activities</Link>}
      <h1 className="font-display text-3xl">{className ?? "Class activities"}</h1>
      {data.status === "index" ? (
        <ul className="grid gap-3">
          {ACTIVITY_CLASSES.map((name) => (
            <li key={name}><Link to="/youth-activities/manage/classes" search={{ class: name, through: search.through }}
              className="block rounded border border-rule bg-surface p-3">{name}</Link></li>
          ))}
        </ul>
      ) : data.status === "ready" && className ? (
        <>
          <p>Editing a Combined activity updates it for every class that attends.</p>
          <form className="flex items-end gap-3" key={data.through} onSubmit={(event) => {
            event.preventDefault();
            const through = String(new FormData(event.currentTarget).get("through") ?? "");
            void navigate({ search: { ...search, through } });
          }}>
            <label className="grid gap-1">Through <input type="date" name="through" defaultValue={data.through}
              className="rounded border border-rule bg-surface px-2 py-2" required /></label>
            <button className="rounded border border-rule px-2 py-2">Update range</button>
          </form>
          {!data.rows.length ? <p>No Wednesdays in this range.</p> : (
            <ClassActivityGridForm key={`${className}:${data.through}`} rows={data.rows} activityClass={className}
              throughDate={data.through} userId={data.userId} preloaded
              fetchRows={async (name, through) => {
                const data = await getClassActivityPlan({ data: { class: name, through } });
                return data.status === "ready" ? data.rows : [];
              }}
              saveRows={(form, baseline) => {
                form.set("action", "save");
                form.set("baseline", JSON.stringify(baseline));
                return change(form);
              }}
              remove={async (id) => {
                const form = new FormData();
                form.set("action", "delete");
                form.set("activity_id", id);
                return change(form);
              }} />
          )}
        </>
      ) : <p>Your account doesn’t have access to manage class activities.</p>}
    </section>
  );
}
