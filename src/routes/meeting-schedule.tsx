import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { GenerateForm } from "@/components/schedule/GenerateForm";
import { RulesManager } from "@/components/schedule/RulesManager";
import { changeMeetingSchedule, getMeetingSchedule, runMeetingGeneration } from "@/src/features/meetings/meeting-schedule.functions";
import { meetingDashboardKey } from "@/src/features/meetings/meeting.queries";

const scheduleQuery = queryOptions({ queryKey: ["meeting-schedule"], queryFn: () => getMeetingSchedule() });

export const Route = createFileRoute("/meeting-schedule")({
  loader: async ({ location, context }) => {
    const schedule = await context.queryClient.fetchQuery(scheduleQuery);
    if (schedule.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  head: () => ({ meta: [{ title: "Meeting schedule" }] }),
  component: MeetingSchedule,
});

function MeetingSchedule() {
  const { data } = useSuspenseQuery(scheduleQuery);
  const queryClient = useQueryClient();
  const refreshMeetings = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: meetingDashboardKey }),
      queryClient.invalidateQueries({ queryKey: ["calendar"] }),
    ]);
  };

  const change = useMutation({
    mutationFn: (form: FormData) => changeMeetingSchedule({ data: form }),
    onSettled: async () => {
      await Promise.all([queryClient.invalidateQueries(scheduleQuery), refreshMeetings()]);
    },
  });
  const generate = useMutation({
    mutationFn: (form: FormData) => runMeetingGeneration({ data: form }),
    onSettled: refreshMeetings,
  });

  async function saveRule(action: string, form = new FormData(), id?: string) {
    form.set("action", action);
    if (id) form.set("rule_id", id);
    try {
      return await change.mutateAsync(form);
    } catch {
      return { error: "Could not update the meeting rule." };
    }
  }

  const changeError = change.data && "error" in change.data ? change.data.error : null;

  return (
    <section className="grid gap-4">
      <Link to="/dashboard" search={{ type: undefined, readonly: undefined, past: undefined }} className="w-fit underline">Meetings</Link>
      <h1 className="font-display text-3xl">Meeting schedule</h1>
      {data.status !== "ready" ? <p>You can’t manage the meeting schedule with this account.</p> : (
        <fieldset disabled={change.isPending || generate.isPending} className="grid gap-4">
          <RulesManager rules={data.rules} meetingTypes={data.meetingTypes}
            onAdd={(form) => saveRule("add", form)}
            onUpdate={(id, form) => saveRule("edit", form, id)}
            onDelete={(id) => saveRule("delete", undefined, id)}
            onToggle={(id, active) => saveRule(active ? "pause" : "resume", undefined, id)}
          />
          {(change.isError || changeError) && ["delete", "pause", "resume"].includes(String(change.variables?.get("action"))) &&
            <p role="alert">{changeError ?? "Could not update the meeting rule."}</p>}
          <GenerateForm
            heading="Generate meetings" itemLabelSingular="meeting" itemLabelPlural="meetings"
            action={async (_previous, form) => {
              try {
                return await generate.mutateAsync(form);
              } catch {
                return { error: "Could not generate meetings." };
              }
            }}
          />
        </fieldset>
      )}
    </section>
  );
}
