import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { RabnmPlanningCategorySection } from "@/components/rabnm-planning/RabnmPlanningCategorySection";
import { RABNM_PLANNING_TYPES } from "@/lib/data/sacrament-constants";
import { changeRabnmQueue } from "@/src/features/rabnm/rabnm.functions";
import { rabnmQueueQuery, refreshRabnm } from "@/src/features/rabnm/rabnm.queries";

export const Route = createFileRoute("/rabnm-planning")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(rabnmQueueQuery);
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: RabnmPlanning,
});

function RabnmPlanning() {
  const { data } = useSuspenseQuery(rabnmQueueQuery);
  const client = useQueryClient();

  async function change(form: FormData) {
    const result = await changeRabnmQueue({ data: form });
    if (result.success) await refreshRabnm(client);
    return result;
  }

  return (
    <section className="grid gap-4">
      <h1 className="font-display text-display-l">Recognitions and advancements</h1>
      {data.status !== "ready" ? <p>Your account doesn’t have access to Ward Business planning.</p> : (
        RABNM_PLANNING_TYPES.map(({ value, label }) => (
          <RabnmPlanningCategorySection key={value} type={value} label={label} items={data.pool[value]} people={data.people}
            add={(form) => { form.set("action", "create"); return change(form); }}
            remove={(id) => {
              const form = new FormData();
              form.set("action", "remove");
              form.set("plan_id", id);
              return change(form);
            }} />
        ))
      )}
    </section>
  );
}
