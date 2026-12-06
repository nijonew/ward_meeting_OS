import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { AnnouncementForm } from "@/components/submit/AnnouncementForm";
import { saveAnnouncement } from "./announcement-manager.functions";
import { announcementEditorQuery, announcementsKey } from "./announcement.queries";

export function AnnouncementEditor({ id }: { id?: string }) {
  const { data } = useSuspenseQuery(announcementEditorQuery(id));
  const client = useQueryClient();
  const navigate = useNavigate();
  const update = useMutation({
    mutationFn: (form: FormData) => saveAnnouncement({ data: form }),
    onSuccess: async (result) => {
      if (!result.success) return;
      await Promise.all([
        client.invalidateQueries({ queryKey: announcementsKey }),
        client.invalidateQueries({ queryKey: ["calendar"] }),
        client.invalidateQueries({ queryKey: ["meetings"] }),
      ]);
      await navigate({ to: id ? "/announcements" : "/announcements/public" });
    },
  });

  return (
    <section className="grid gap-3">
      <Link to={id ? "/announcements" : "/announcements/public"} className="w-fit underline">Announcements</Link>
      <h1 className="font-display text-3xl">{id ? "Edit announcement" : "Submit announcement"}</h1>
      {data.status === "ready" ? (
        <AnnouncementForm initial={data.announcement ?? undefined} mode={id ? "edit" : "create"}
          pending={update.isPending} onSubmit={async (form) => {
            if (id) form.set("announcement_id", id);
            update.mutate(form);
          }} />
      ) : (
        <p>{data.status === "missing" ? "This announcement is unavailable." : "Your account doesn’t have access to this form."}</p>
      )}
      {(update.isError || update.data?.error) && <p role="alert">{update.data?.error ?? "Could not save the announcement."}</p>}
    </section>
  );
}
