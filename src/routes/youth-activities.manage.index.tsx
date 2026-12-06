import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { GenerateForm } from "@/components/schedule/GenerateForm";
import { YouthActivityScheduleManager } from "@/components/schedule/YouthActivityScheduleManager";
import { AddActivityForm } from "@/components/youth-activities/AddActivityForm";
import { changeYouthActivity } from "@/src/features/youth-activities/youth-activities.functions";
import { useYouthScheduleChange, youthManagementQuery } from "@/src/features/youth-activities/youth-activity-management";

const query = youthManagementQuery("rules");
export const Route = createFileRoute("/youth-activities/manage/")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(query);
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: ManageYouthActivities,
});

function ManageYouthActivities() {
  const { data } = useSuspenseQuery(query);
  const { mutation, submit } = useYouthScheduleChange();
  const client = useQueryClient();

  return (
    <section className="grid gap-4">
      <Link to="/youth-activities" search={{ readonly: undefined }} className="w-fit underline">Youth activities</Link>
      <h1 className="font-display text-3xl">Manage youth activities</h1>
      {data.status !== "rules" ? <p>Your account doesn’t have access to manage youth activities.</p> : (
        <>
          <Link to="/youth-activities/manage/classes" search={{ class: undefined, through: undefined }} className="w-fit underline">Class activities</Link>
          <Link to="/youth-activities/manage/rotations" className="w-fit underline">Combined activity rotations</Link>
          <Link to="/youth-activity-cancellations" className="w-fit underline">Activity cancellations</Link>
          <AddActivityForm add={async (form) => {
            form.set("action", "add");
            const result = await changeYouthActivity({ data: form });
            await Promise.all([["youth-activities"], ["youth-activity-view"], ["scheduled-events"], ["calendar"]]
              .map((queryKey) => client.invalidateQueries({ queryKey })));
            return "error" in result && result.error ? { error: result.error } : { success: true };
          }} />
          <fieldset disabled={mutation.isPending} className="grid gap-4">
            <GenerateForm action={(_previous, form) => submit("generate-combined", form)} heading="Generate combined activities"
              itemLabelSingular="activity" itemLabelPlural="activities" />
            <YouthActivityScheduleManager rules={data.rules} onAdd={(form) => submit("rule-add", form)}
              onUpdate={(id, form) => submit("rule-edit", form, id)}
              onDelete={(id) => submit("rule-delete", undefined, id)}
              onToggle={(id, active) => submit(active ? "rule-pause" : "rule-resume", undefined, id)} />
            <GenerateForm action={(_previous, form) => submit("generate-rules", form)} heading="Generate activities from rules"
              itemLabelSingular="activity" itemLabelPlural="activities" />
          </fieldset>
          {["rule-delete", "rule-pause", "rule-resume"].includes(String(mutation.variables?.get("action"))) &&
            (mutation.data?.error || mutation.isError) && <p role="alert">{mutation.data?.error ?? "Could not update the rule."}</p>}
        </>
      )}
    </section>
  );
}
