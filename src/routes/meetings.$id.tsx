import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { MeetingTabNav } from "@/src/components/MeetingTabNav";
import { MeetingWeekNav } from "@/src/components/MeetingWeekNav";
import { meetingShellQuery } from "@/src/features/meetings/meeting.queries";

export const Route = createFileRoute("/meetings/$id")({
  loader: async ({ params, context }) => { await context.queryClient.fetchQuery(meetingShellQuery(params.id)); },
  component: MeetingShell,
});

function MeetingShell() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(meetingShellQuery(id));

  return (
    <>
      {data.status === "ready" && data.showNav && (
        <>
          <MeetingWeekNav previous={data.adjacent.previous} next={data.adjacent.next} />
          <MeetingTabNav id={id} meetingType={data.meetingType} />
        </>
      )}
      <Outlet />
    </>
  );
}
