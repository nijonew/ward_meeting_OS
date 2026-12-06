import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, redirect, useRouter } from "@tanstack/react-router";
import type { FormEvent, ReactNode } from "react";
import { allProgramItemOptions } from "@/lib/data/sacrament-program-shared";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import { addMeetingProgramItem, getMeetingPlanning, saveMeetingMusic, saveMeetingPublication, saveMeetingSpeaker } from "../features/meetings/planning.functions";

export const Route = createFileRoute("/meetings/$id/planning")({
  loader: async ({ params }) => {
    const result = await getMeetingPlanning({ data: params.id });
    if (result.status === "signed-out") throw redirect({ to: "/login", search: { error: undefined } });
    if (result.status === "missing") throw notFound();
    if (result.status === "public") throw redirect({ to: "/meetings/$id/public", params });
    if (result.status === "conducting") throw redirect({ to: "/meetings/$id/conducting", params });
    return result;
  },
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "Meeting planning" }] }),
  component: PlanningPage,
});

type Save = (form: FormData) => Promise<{ error?: string; success?: boolean }>;

function PlanningForm({ id, save, children, submitLabel = "Save" }: { id: string; save: Save; children: ReactNode; submitLabel?: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: async (result) => {
      if (!result.success) return;
      await queryClient.invalidateQueries({ queryKey: ["meetings", id] });
      await router.invalidate();
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    mutation.mutate(new FormData(event.currentTarget));
  }

  return (
    <form onSubmit={submit} className="flex flex-col items-start gap-3 rounded border border-rule bg-surface p-4">
      <input name="meeting_id" type="hidden" value={id} />
      {children}
      <button type="submit" disabled={mutation.isPending} className="rounded bg-accent px-3 py-1 text-paper">
        {mutation.isPending ? "Saving…" : submitLabel}
      </button>
      {(mutation.data?.error || mutation.isError) && <p role="alert">{mutation.data?.error ?? "Could not save. Try again."}</p>}
      {mutation.data?.success && <p role="status">Saved</p>}
    </form>
  );
}

function PlanningPage() {
  const { id } = Route.useParams();
  const data = Route.useLoaderData();
  if (data.status === "unavailable") return <p>Planning is unavailable for this meeting.</p>;
  if (data.status === "archived") return (
    <section className="flex flex-col gap-3">
      <h1 className="font-display text-3xl">Archived meeting</h1>
      {data.isSacrament && <Link to="/meetings/$id/public" params={{ id }} className="underline">Public program</Link>}
    </section>
  );
  if (data.status !== "ready") return null;

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-3xl">{data.meeting.title}</h1>
        <p className="text-sm text-ink-muted">{formatAnnouncementDate(data.meeting.date)}{data.meeting.cancelled && " · Cancelled"}</p>
      </div>
      <nav className="flex gap-4 text-sm underline" aria-label="Meeting views">
        {data.canConduct && <Link to="/meetings/$id/conducting" params={{ id }}>Conducting</Link>}
        <Link to="/meetings/$id/public" params={{ id }}>Public program</Link>
      </nav>
      <PlanningForm id={id} save={(form) => saveMeetingPublication({ data: form })}>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="ready_for_public" defaultChecked={data.readyForPublic} />
          Ready for public viewing
        </label>
      </PlanningForm>
      <section className="flex flex-col gap-3">
        <h2 className="font-display text-xl">Teaching program</h2>
        <PlanningForm id={id} save={(form) => addMeetingProgramItem({ data: form })} submitLabel="Add item">
          <label className="flex w-full flex-col gap-1">
            Program item
            <select name="item_key" required className="rounded border border-rule px-2 py-1">
              <option value="">Choose an item</option>
              {allProgramItemOptions()
                .filter(({ key }) => key === "intermediate_hymn" || !data.program.some((item) => item.itemKey === key))
                .map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        </PlanningForm>
        {data.program.length === 0 && <p>No teaching items are scheduled.</p>}
        {data.program.map((item) => item.kind === "speaker" || item.kind === "youth_speaker" ? (
          <PlanningForm key={item.id} id={id} save={(form) => saveMeetingSpeaker({ data: form })}>
            <input type="hidden" name="slot" value={item.itemKey} />
            <label className="flex w-full flex-col gap-1">
              {item.label}
              <select name="person_id" defaultValue={item.personId} className="rounded border border-rule px-2 py-1">
                <option value="">Choose a person or enter a guest</option>
                {data.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                {item.personId && !data.people.some((person) => person.id === item.personId) &&
                  <option value={item.personId}>Current assignment</option>}
              </select>
            </label>
            <label className="flex w-full flex-col gap-1">
              Guest name
              <input name="guest_name" defaultValue={item.guestName} maxLength={200} className="rounded border border-rule px-2 py-1" />
            </label>
          </PlanningForm>
        ) : item.kind === "musical_number" || item.kind === "intermediate_hymn" ? (
          <PlanningForm key={item.id} id={id} save={(form) => saveMeetingMusic({ data: form })}>
            <input type="hidden" name="slot" value={item.itemKey} />
            <h3 className="font-semibold">{item.label}</h3>
            {item.kind === "intermediate_hymn" && (
              <label className="flex w-full flex-col gap-1">
                Hymn number
                <input name="hymn_number" defaultValue={item.hymnNumber} maxLength={32} className="rounded border border-rule px-2 py-1" />
              </label>
            )}
            <label className="flex w-full flex-col gap-1">
              Title
              <input name="piece_name" defaultValue={item.title} maxLength={200} className="rounded border border-rule px-2 py-1" />
            </label>
            {item.kind === "musical_number" && (
              <>
                <label className="flex w-full flex-col gap-1">
                  Performer
                  <input name="performer" defaultValue={item.performer} maxLength={200} className="rounded border border-rule px-2 py-1" />
                </label>
                <label className="flex w-full flex-col gap-1">
                  Accompanist
                  <select name="accompanist_id" defaultValue={item.accompanistId} className="rounded border border-rule px-2 py-1">
                    <option value="">Choose a person</option>
                    {data.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                    {item.accompanistId && !data.people.some((person) => person.id === item.accompanistId) &&
                      <option value={item.accompanistId}>Current assignment</option>}
                  </select>
                </label>
              </>
            )}
          </PlanningForm>
        ) : <p key={item.id}>{item.label}</p>)}
      </section>
    </section>
  );
}
