import { createFileRoute, notFound } from "@tanstack/react-router";
import { PublicProgram } from "@/components/meetings/PublicProgram";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import { getPublicProgram } from "../features/meetings/public-program.functions";

export const Route = createFileRoute("/meetings/$id/public")({
  loader: async ({ params }) => {
    const program = await getPublicProgram({ data: params.id });
    if (program.status === "missing") throw notFound();
    return program;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData?.status === "ready" ? loaderData.view.meetingTitle : "Sacrament Meeting Program" }],
  }),
  component: PublicMeetingPage,
});

function PublicMeetingPage() {
  const program = Route.useLoaderData();
  if (program.status === "unavailable") {
    return <p className="text-ink-muted">This program isn’t available right now.</p>;
  }

  const title = program.status === "ready" ? program.view.meetingTitle : program.title;
  const date = program.status === "ready" ? program.view.meetingDate : program.date;
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="font-display text-3xl">{title}</h1>
        <p className="text-sm text-ink-muted">{formatAnnouncementDate(date)}</p>
      </div>
      {program.status === "ready" ? <PublicProgram view={program.view} /> : (
        <p className="text-ink-muted">
          {program.reason ? `This meeting has been cancelled for ${program.reason}.` : "This meeting has been cancelled."}
        </p>
      )}
    </section>
  );
}
