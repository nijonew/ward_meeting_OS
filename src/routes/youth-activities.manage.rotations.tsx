import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { RotationMonthsForm } from "@/components/youth-activities/RotationMonthsForm";
import { WeeklyActivityTypesForm } from "@/components/youth-activities/WeeklyActivityTypesForm";
import { classesForCombinedGroup } from "@/lib/data/class-activities-shared";
import { useYouthScheduleChange, youthManagementQuery } from "@/src/features/youth-activities/youth-activity-management";

const query = youthManagementQuery("rotations");
export const Route = createFileRoute("/youth-activities/manage/rotations")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(query);
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: YouthRotations,
});

function YouthRotations() {
  const { data } = useSuspenseQuery(query);
  const { mutation, submit } = useYouthScheduleChange();

  return (
    <section className="grid gap-4">
      <Link to="/youth-activities/manage" className="w-fit underline">Manage youth activities</Link>
      <h1 className="font-display text-display-l">Combined activity rotations</h1>
      {data.status !== "rotations" ? <p>Your account doesn’t have access to manage youth activity rotations.</p> : (
        <fieldset disabled={mutation.isPending} className="grid gap-4">
          <WeeklyActivityTypesForm {...data.weekly} save={(form) => submit("weekly", form)} />
          {data.rotations.filter(({ id }) => id).map((rotation) => (
            <section key={rotation.key} className="rounded border border-rule bg-surface p-4">
              <h2 className="font-display text-display-m">{rotation.label}</h2>
              <RotationMonthsForm rotationId={rotation.id} months={rotation.months} currentMonth={data.month}
                eligibleClasses={classesForCombinedGroup(rotation.label) ?? []} save={(form) => submit("rotation", form)} />
            </section>
          ))}
        </fieldset>
      )}
    </section>
  );
}
