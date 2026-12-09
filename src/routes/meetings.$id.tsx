import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, Outlet } from "@tanstack/react-router";
import { MeetingTabNav } from "@/src/components/MeetingTabNav";
import { MeetingWeekNav } from "@/src/components/MeetingWeekNav";
import { meetingShellQuery } from "@/src/features/meetings/meeting.queries";

export const Route = createFileRoute("/meetings/$id")({
  loader: async ({ params, context }) => {
    const shell = await context.queryClient.fetchQuery(meetingShellQuery(params.id));
    // Checked here, at the shared parent layout, so an invalid or
    // absent id 404s before any child route's own loader/component
    // ever runs -- every sibling route (`meetings.$id.planning.tsx`
    // etc.) still re-checks this independently for its own data, so
    // this is belt-and-suspenders, not their only defense.
    if (shell.status === "missing") throw notFound();
  },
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
