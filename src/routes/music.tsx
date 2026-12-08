import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { BulkMusicEntry } from "@/components/music/BulkMusicEntry";
import { AdminGrid } from "@/src/features/admin/admin-grid";
import { adminGridQuery } from "@/src/features/admin/admin-grid.queries";
import { meetingDashboardKey } from "@/src/features/meetings/meeting.queries";
import { getMusicPeople, submitMusicPaste } from "@/src/features/music/music.functions";

const grid = { workspace: "music", table: "sacrament_music" } as const;
const peopleQuery = queryOptions({ queryKey: ["music-people"], queryFn: () => getMusicPeople() });

export const Route = createFileRoute("/music")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(adminGridQuery(grid));
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
    if (data.status === "ready") await context.queryClient.fetchQuery(peopleQuery);
  },
  component: MusicWorkspace,
});

function MusicWorkspace() {
  const { data } = useSuspenseQuery(adminGridQuery(grid));
  return (
    <>
      <AdminGrid {...grid} />
      {data.status === "ready" && <MusicPaste />}
    </>
  );
}

function MusicPaste() {
  const { data: people } = useSuspenseQuery(peopleQuery);
  const client = useQueryClient();
  return (
    <BulkMusicEntry people={people} submit={async (text) => {
      const result = await submitMusicPaste({ data: text });
      const keys = [meetingDashboardKey, ["calendar"], ["meetings"]];
      if (result.count) keys.push(["admin-grid", grid.table]);
      await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
      return result;
    }} />
  );
}
