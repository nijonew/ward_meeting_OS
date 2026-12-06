import { queryOptions, useQueryClient, useSuspenseQuery, type QueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { TeachingGridForm } from "@/components/youth-teaching-planning/TeachingGridForm";
import { TeachingGridReadOnly } from "@/components/youth-teaching-planning/TeachingGridReadOnly";
import type { TeachingGridRow } from "@/lib/data/teaching-grid-read";
import { getTeachingPage, saveTeachingChanges, teachingSearch, type TeachingChange, type TeachingPageMode } from "./teaching.functions";

type Search = ReturnType<typeof teachingSearch>;
const title = {
  "youth-view": "YM/YW lessons",
  "adult-view": "Elders Quorum and Relief Society lessons",
  "youth-edit": "YM/YW teaching planning",
  "adult-edit": "Elders Quorum and Relief Society teaching planning",
};

const paths = {
  "youth-view": "/ym-yw-lessons", "adult-view": "/adult-teaching-lessons",
  "youth-edit": "/youth-teaching-planning", "adult-edit": "/adult-teaching-planning",
} as const;

export function teachingPageQuery(mode: TeachingPageMode, search: Search) {
  return queryOptions({
    queryKey: ["teaching-schedules", mode, search],
    queryFn: () => getTeachingPage({ data: { mode, ...search } }),
  });
}

export async function loadTeachingPage(client: QueryClient, mode: TeachingPageMode, search: Search) {
  const data = await client.fetchQuery(teachingPageQuery(mode, search));
  if (data.status === "ready" && mode.endsWith("-edit")) {
    for (const grid of data.grids) client.setQueryData(["teaching-grid", grid.teachingClass, data.through], grid.rows);
  }
  return data;
}

function changedRows(form: FormData, baseline: TeachingGridRow[]): TeachingChange[] {
  return baseline.flatMap((row) => {
    const field = (name: string) => String(form.get(`${row.classDate}::${name}`) ?? "").trim() || null;
    const old = {
      teacher_name: row.teacher || null, topic: row.topic || null, notes: row.notes || null,
      cancelled: row.cancelled, cancellation_note: row.cancellationNote || null,
    };
    const cancelled = form.getAll(`${row.classDate}::cancelled`).includes("true");
    const next = {
      teacher_name: field("teacher"), topic: field("topic"), notes: field("notes"),
      cancelled, cancellation_note: cancelled ? old.cancellation_note : null,
    };
    if (Object.keys(next).every((key) => next[key as keyof typeof next] === old[key as keyof typeof old])) return [];
    return [{
      date: row.classDate, expected: row.recorded ? old : null,
      next: Object.values(next).some(Boolean) ? next : null,
    }];
  });
}

export function TeachingPage({ mode, search }: { mode: TeachingPageMode; search: Search }) {
  const { data } = useSuspenseQuery(teachingPageQuery(mode, search));
  const client = useQueryClient();
  const navigate = useNavigate();
  const editing = mode.endsWith("-edit");
  const youth = mode.startsWith("youth");

  async function reloadRows(teachingClass: string, through: string) {
    const fresh = await client.fetchQuery(teachingPageQuery(mode, { class: youth ? teachingClass : undefined, through }));
    return fresh.status === "ready" ? fresh.grids.find((grid) => grid.teachingClass === teachingClass)?.rows ?? [] : [];
  }

  return (
    <section className="grid gap-4">
      {mode === "youth-edit" && search.class && (
        <Link to="/youth-teaching-planning" search={{ through: search.through, class: undefined }} className="w-fit underline">{title[mode]}</Link>
      )}
      <h1 className="font-display text-3xl">{mode === "youth-edit" && search.class ? search.class : title[mode]}</h1>
      {!editing && data.status === "ready" && data.canEdit && (
        <Link to={youth ? "/youth-teaching-planning" : "/adult-teaching-planning"}
          search={{ through: search.through, class: undefined }} className="w-fit underline">Plan lessons</Link>
      )}
      {data.status === "unverified" ? <p>An admin needs to verify your account before you can see lesson schedules.</p>
        : data.status !== "ready" ? <p>Your account doesn’t have access to this class.</p>
        : editing && !data.classes.length ? <p>You don’t have any classes to plan.</p>
        : mode === "youth-edit" && !search.class ? (
          <ul className="grid gap-2">
            {data.classes.map((name) => <li key={name}>
              <Link to="/youth-teaching-planning" search={{ through: search.through, class: name }} className="underline">{name}</Link>
            </li>)}
          </ul>
        ) : (
          <>
            <form key={data.through} className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
              event.preventDefault();
              const through = String(new FormData(event.currentTarget).get("through") ?? "");
              void navigate({ to: paths[mode], search: { ...search, through } });
            }}>
              <label className="grid gap-1">Through <input name="through" type="date" defaultValue={data.through} required className="rounded border border-rule bg-surface px-2 py-2" /></label>
              <button className="rounded border border-rule px-3 py-2">Update range</button>
            </form>
            <div className={data.grids.length > 1 ? "grid gap-5 lg:grid-cols-2" : "grid gap-5"}>
              {data.grids.map((grid) => (
                <section key={`${grid.teachingClass}:${data.through}`} className="min-w-0 rounded border border-rule bg-surface p-3">
                  {mode !== "youth-edit" && <h2 className="font-display text-xl">{grid.teachingClass}</h2>}
                  {!grid.rows.length ? <p>No Sundays in this range.</p> : editing ? (
                    <TeachingGridForm teachingClass={grid.teachingClass} rows={grid.rows} throughDate={data.through} userId={data.userId}
                      preloaded fetchRows={reloadRows} saveRows={async (form, baseline) => {
                        const result = await saveTeachingChanges({ data: { teachingClass: grid.teachingClass, changes: changedRows(form, baseline) } });
                        if (result.success) await client.invalidateQueries({ queryKey: ["teaching-schedules"] });
                        return result;
                      }} />
                  ) : <TeachingGridReadOnly rows={grid.rows} showTeacher={youth} showNotes={youth} />}
                </section>
              ))}
            </div>
          </>
        )}
    </section>
  );
}
