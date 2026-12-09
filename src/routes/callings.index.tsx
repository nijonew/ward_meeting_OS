import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { CALLING_TITLE_PREFIXES } from "@/lib/data/calling-title-prefixes";
import { addCalling } from "@/src/features/callings/roster.functions";
import { refreshCallingPlanning } from "@/src/features/callings/planning.queries";
import { callingRosterQuery } from "@/src/features/callings/roster.queries";

export const Route = createFileRoute("/callings/")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(callingRosterQuery);
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: Callings,
});

function Callings() {
  const { data } = useSuspenseQuery(callingRosterQuery);
  const queryClient = useQueryClient();
  const add = useMutation({
    mutationFn: async ({ fields }: { fields: FormData; form: HTMLFormElement }) => {
      const result = await addCalling({ data: fields });
      if (result.error) throw new Error(result.error);
    },
    onSuccess: async (_, { form }) => {
      form.reset();
      await refreshCallingPlanning(queryClient);
    },
  });
  return (
    <section className="grid gap-4">
      <h1 className="font-display text-display-l">Callings</h1>
      {data.status !== "ready" ? <p>Your account doesn’t have access to manage callings.</p> : (
        <>
          <form className="flex flex-wrap gap-2" onSubmit={(event) => {
            event.preventDefault();
            if (add.isPending) return;
            const form = event.currentTarget;
            add.mutate({ fields: new FormData(form), form });
          }}>
            <input name="name" aria-label="Calling name" placeholder="Calling name" required
              className="rounded border border-rule px-3 py-2" />
            <select name="title_prefix" aria-label="Title prefix" className="rounded border border-rule px-3 py-2">
              <option value="">No title prefix</option>
              {CALLING_TITLE_PREFIXES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
            <button type="submit" disabled={add.isPending} className="rounded border border-rule px-3 py-2">
              {add.isPending ? "Adding…" : "Add calling"}
            </button>
            {add.isError && <p className="w-full text-danger" role="alert">{add.error.message}</p>}
          </form>
          {data.callings.length === 0 ? <p>No callings yet.</p> : (
            <ul className="grid gap-2">
              {data.callings.map((calling) => (
                <li key={calling.id}>
                  <Link to="/callings/$id" params={{ id: calling.id }}
                    className="flex justify-between gap-4 rounded border border-rule bg-surface p-4 hover:bg-ink/5">
                    <span>{calling.name}{!calling.active && <small className="ml-2 text-ink-muted">Inactive</small>}</span>
                    <span className="text-ink-muted">{calling.current_holder_name ?? "Vacant"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
