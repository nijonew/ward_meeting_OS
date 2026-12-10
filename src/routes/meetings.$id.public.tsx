import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { PublicProgram } from "@/components/meetings/PublicProgram";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import { publicProgramQuery } from "../features/meetings/meeting.queries";

export const Route = createFileRoute("/meetings/$id/public")({
  loader: async ({ params, context }) => {
    const program = await context.queryClient.fetchQuery(publicProgramQuery(params.id));
    if (program.status === "missing") throw notFound();
    return program.status === "ready" ? program.view.meetingTitle : "Sacrament Meeting Program";
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ?? "Sacrament Meeting Program" }],
  }),
  errorComponent: PublicProgramError,
  component: PublicMeetingPage,
});

function PublicProgramError() {
  const router = useRouter();
  return (
    <div role="alert">
      <p>Could not load the Sacrament Meeting program.</p>
      <button type="button" onClick={() => void router.invalidate()}>Try again</button>
    </div>
  );
}

function PublicMeetingPage() {
  const { id } = Route.useParams();
  const { data: program } = useSuspenseQuery(publicProgramQuery(id));
  if (program.status === "missing") return <p>Could not load this meeting.</p>;
  if (program.status === "unavailable") {
    return <p className="text-ink-muted">This program isn’t available right now.</p>;
  }

  const title = program.status === "ready" ? program.view.meetingTitle : program.title;
  const date = program.status === "ready" ? program.view.meetingDate : program.date;
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="font-display text-display-l">{title}</h1>
        <p className="text-body text-ink-muted">{formatAnnouncementDate(date)}</p>
      </div>
      {program.status === "ready" ? <PublicProgram view={program.view} /> : (
        <p className="text-ink-muted">
          {program.reason ? `This meeting has been cancelled for ${program.reason}.` : "This meeting has been cancelled."}
        </p>
      )}
    </section>
  );
}
