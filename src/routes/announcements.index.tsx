import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { updateAnnouncementInbox, type InboxUpdate } from "@/src/features/announcements/announcement-manager.functions";
import { invalidateAnnouncementGrids, invalidateAnnouncementViews } from "@/src/features/announcements/announcement-cache";
import { announcementInboxQuery } from "@/src/features/announcements/announcement.queries";
import { invalidateAgendaGrids, invalidateAgendaViews } from "@/src/features/meetings/meeting-cache";

export const Route = createFileRoute("/announcements/")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(announcementInboxQuery);
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: AnnouncementsInbox,
});

function AnnouncementsInbox() {
  const { data } = useSuspenseQuery(announcementInboxQuery);
  const client = useQueryClient();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const update = useMutation({
    mutationFn: (input: InboxUpdate) => updateAnnouncementInbox({ data: input }),
    onMutate: async ({ kind, id, action }) => {
      if (action === "delete") return;
      await client.cancelQueries({ queryKey: announcementInboxQuery.queryKey });
      const previous = client.getQueryData(announcementInboxQuery.queryKey);
      if (previous?.status !== "ready") return;
      const optimistic = client.setQueryData<typeof previous>(announcementInboxQuery.queryKey, {
        ...previous,
        announcements: kind === "announcement"
          ? previous.announcements.map((item) => item.id === id ? { ...item, status: action } : item)
          : previous.announcements,
        agenda: kind === "agenda"
          ? previous.agenda.map((item) => item.id === id ? { ...item, status: action } : item)
          : previous.agenda,
      });
      return { previous, optimistic };
    },
    onSettled: async (result, error, input, snapshot) => {
      if ((error || result?.error) && snapshot && client.getQueryData(announcementInboxQuery.queryKey) === snapshot.optimistic) {
        client.setQueryData(announcementInboxQuery.queryKey, snapshot.previous);
      }
      if (result?.success) setDeleteId(null);
      if (input.kind === "announcement") {
        await Promise.all([invalidateAnnouncementViews(client), invalidateAnnouncementGrids(client)]);
      } else {
        await Promise.all([
          invalidateAgendaViews(client, []),
          invalidateAgendaGrids(client),
        ]);
      }
    },
  });

  return (
    <section className="grid gap-4">
      <h1 className="font-display text-display-l">Manage announcements</h1>
      <Link to="/announcements/public" className="w-fit underline">Public announcements</Link>
      {data.status !== "ready" ? <p>Your account doesn’t have access to manage announcements.</p> : (
        <>
          <Link to="/announcements/grid" className="w-fit underline">Edit in table</Link>
          {([["Announcements", "announcement", data.announcements], ["Unassigned agenda items", "agenda", data.agenda]] as const).map(([title, kind, items]) => (
            <section key={kind} className="grid gap-2">
              {kind === "agenda" && <h2 className="font-display text-display-m">{title}</h2>}
              {!items.length ? <p>{kind === "agenda" ? "No unassigned items." : "No announcements yet."}</p> : (
                <ul className="grid gap-2">
                  {items.map(({ id, title, body, status }) => (
                    <li key={id} className="grid gap-2 rounded border border-rule bg-surface p-3">
                      <h3 className="font-display text-display-s">{title}</h3>
                      {body && <p className="whitespace-pre-wrap">{body}</p>}
                      <div className="flex flex-wrap gap-3">
                        <span className="capitalize">{status}</span>
                        {kind === "announcement" && (
                          <Link to="/announcements/$id/edit" params={{ id }} className="underline">Edit</Link>
                        )}
                        <button type="button" className="underline" disabled={update.isPending}
                          onClick={() => update.mutate({ kind, id, action: status === "published" ? "archived" : "published" })}>
                          {status === "published" ? "Archive" : "Publish"}
                        </button>
                        {kind === "announcement" && deleteId !== id && (
                          <button type="button" className="text-danger underline" disabled={update.isPending}
                            onClick={() => setDeleteId(id)}>Delete</button>
                        )}
                      </div>
                      {kind === "announcement" && deleteId === id && (
                        <div className="flex flex-wrap gap-3">
                          <p>Permanently delete this announcement?</p>
                          <button type="button" className="text-danger underline" disabled={update.isPending}
                            onClick={() => update.mutate({ kind, id, action: "delete" })}>Delete announcement</button>
                          <button type="button" className="underline" disabled={update.isPending} onClick={() => setDeleteId(null)}>Go back</button>
                        </div>
                      )}
                      {update.variables?.id === id && (update.data?.error || update.isError) &&
                        <p role="alert">{update.data?.error ?? "Could not update the submission."}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </>
      )}
    </section>
  );
}
