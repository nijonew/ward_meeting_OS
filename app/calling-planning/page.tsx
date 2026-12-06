import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import {
  getAllCallingPlanningRows,
  getCallingOptions,
  formatCallingOptionLabel,
  DEFAULT_CALLING_STATUSES,
  DEFAULT_RELEASE_STATUSES,
} from "@/lib/data/calling-planning";
import { getActivePeople } from "@/lib/data/people";
import { getUpcomingMeetings } from "@/lib/data/meetings";
import { getSelectOptions } from "@/lib/data/select-options";
import { saveCallingPlanningGrid, deleteCallingPlanningEntry, duplicateCallingPlanningEntry, createCallingPlanningEntry } from "@/app/calling-planning/actions";
import { fetchCallingPlanningRows, fetchOpenCallingPlanningCallingIds } from "./query-actions";
import { CallingPlanningTable } from "@/components/calling-planning/CallingPlanningTable";
import { PushCallingForm } from "@/components/calling-planning/PushCallingForm";
import { FormSubmitButton } from "@/components/FormSubmitButton";
import { SearchableSelect } from "@/components/SearchableSelect";

async function saveGrid(form: FormData) {
  "use server";
  return saveCallingPlanningGrid(null, form);
}

export default async function CallingPlanningPage({
  searchParams,
}: {
  searchParams: Promise<{ calling?: string }>;
}) {
  const { user, profile } = await getSessionUser();
  if (!user) redirect("/login");

  if (!hasFeature(profile, "calling_planning")) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col px-6 py-12 sm:px-8">
        <AppHeader tag="Calling Planning" />
        <p className="mt-10 text-ink-muted">Your account doesn&rsquo;t have access to manage calling planning.</p>
      </main>
    );
  }

  const { calling: callingFilter } = await searchParams;

  const [rows, callingOptions, people, meetings, callingStatusOptions, releaseStatusOptions] = await Promise.all([
    getAllCallingPlanningRows(callingFilter),
    getCallingOptions(),
    getActivePeople(),
    getUpcomingMeetings(),
    getSelectOptions("calling_planning.calling_status", DEFAULT_CALLING_STATUSES),
    getSelectOptions("calling_planning.release_status", DEFAULT_RELEASE_STATUSES),
  ]);

  const sacramentMeetings = meetings.filter((m) => m.meetingType === "sacrament-meeting");
  const filteredCallingName = callingFilter ? callingOptions.find((c) => c.id === callingFilter)?.name : null;
  // "(Calling) - (current holder or N/A)" for the add-form's own
  // picker (2026-11-14, the user's own request) -- see
  // formatCallingOptionLabel's own doc comment. `displayName` (2026-11-21
  // bugfix, see SearchableSelect's own doc comment) keeps this field's
  // resting box -- reached whenever `?calling=` pre-fills it -- showing
  // just the plain calling name, same fix as the grid's own Calling
  // column.
  const callingSelectOptions = callingOptions.map((c) => ({ id: c.id, name: formatCallingOptionLabel(c), displayName: c.name }));

  // Bug fix (2026-10-16, the user's own report: "I entered a calling
  // 'to be announced'... the new one didn't land there"). This used to
  // require candidate_person_ids.length > 0 for the calling side,
  // which silently excluded a row with ZERO candidates from this
  // section entirely -- no warning, nothing -- even though neither the
  // new automatic Ward Business sweep (autoAnnounceReadyCallingPlanningItems)
  // nor the manual push below can ever announce a calling with no
  // candidate selected (both require exactly one). The 2+ case already
  // had a visible "narrow down" warning further below; the 0 case had
  // no equivalent at all. Now includes any row with either side marked
  // "To be Announced," regardless of candidate count or whether a
  // release person is set yet, so every blocking reason gets a real,
  // visible message instead of the row just not appearing.
  const readyToAnnounce = rows.filter(
    (r) => !r.announced_meeting_id && (r.calling_status === "to_announce" || r.release_status === "to_announce")
  );

  const addEntry = async (formData: FormData) => {
    "use server";
    await createCallingPlanningEntry(formData);
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 px-6 py-12 sm:px-8">
      <AppHeader tag="Calling Planning" />

      <section className="mt-4">
        <h1 className="rise-in font-display text-3xl leading-tight sm:text-4xl">Calling Planning</h1>
        {filteredCallingName && (
          <p className="mt-2 text-xs text-ink-muted">
            Filtered to <span className="text-ink">{filteredCallingName}</span> &middot;{" "}
            <Link href="/calling-planning" className="hover:text-ink">
              show all callings
            </Link>
          </p>
        )}
        <p className="mt-2 text-xs text-ink-muted">
          <Link href="/callings" className="hover:text-ink">
            Manage the calling roster (add a calling, set the current holder) &rarr;
          </Link>
        </p>
      </section>

      <div className="rounded border border-rule bg-surface p-6">
        <form action={addEntry} className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-ink-muted">
            Calling
            <div className="mt-1">
              <SearchableSelect
                name="calling_id"
                options={callingSelectOptions}
                defaultValue={callingFilter ?? ""}
                placeholder="Choose a calling…"
                required
                className="rounded border border-rule bg-paper px-2 py-1.5 text-xs text-ink"
              />
            </div>
          </label>
          <label className="text-xs text-ink-muted">
            Date Initiated
            <input
              type="date"
              name="date_initiated"
              defaultValue={new Date().toISOString().slice(0, 10)}
              className="mt-1 block rounded border border-rule bg-paper px-2 py-1.5 text-xs text-ink"
            />
          </label>
          <FormSubmitButton
            pendingLabel="Starting..."
            className="rounded bg-accent px-4 py-2 text-xs font-medium text-paper transition-colors hover:bg-accent-deep"
          >
            + Start New Calling Change
          </FormSubmitButton>
        </form>

        {rows.length === 0 ? (
          <p className="mt-4 text-sm text-ink-muted">No calling changes yet.</p>
        ) : (
          <CallingPlanningTable
            rows={rows}
            actions={{
              fetchRows: fetchCallingPlanningRows, fetchOpenIds: fetchOpenCallingPlanningCallingIds,
              add: createCallingPlanningEntry, duplicate: duplicateCallingPlanningEntry,
              save: saveGrid, remove: deleteCallingPlanningEntry,
            }}
            callingFilter={callingFilter}
            callingOptions={callingOptions}
            people={people}
            callingStatusOptions={callingStatusOptions}
            releaseStatusOptions={releaseStatusOptions}
            userId={user?.id ?? null}
          />
        )}
      </div>

      {readyToAnnounce.length > 0 && (
        <section className="rounded border border-rule bg-surface p-6">
          <h2 className="font-display text-xl">Ready to Announce</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Calling Status or Release Status is &ldquo;To be Announced.&rdquo; Add each to an
            upcoming meeting&rsquo;s Ward Business.
          </p>
          <ul className="mt-4 flex flex-col gap-4">
            {readyToAnnounce.map((r) => {
              const callingReady = r.calling_status === "to_announce";
              const callingBlocked =
                callingReady && r.candidate_person_ids.length === 0
                  ? "Select a candidate before the new calling can be announced."
                  : callingReady && r.candidate_person_ids.length > 1
                    ? "Narrow Candidates down to exactly one person before the new calling can be announced."
                    : null;
              const releaseReady = r.release_status === "to_announce";
              const releaseBlocked =
                releaseReady && !r.release_person_id
                  ? "Set a Person Being Released before the release can be announced."
                  : null;
              const canPushSomething = (callingReady && !callingBlocked) || (releaseReady && !releaseBlocked);

              return (
                <li key={r.id} className="rounded border border-rule/60 p-4">
                  <p className="text-sm text-ink">{r.calling_name}</p>
                  {callingBlocked && <p className="mt-2 text-xs text-accent">{callingBlocked}</p>}
                  {releaseBlocked && <p className="mt-2 text-xs text-accent">{releaseBlocked}</p>}
                  {canPushSomething && (
                    <div className="mt-2">
                      <PushCallingForm
                        planningId={r.id}
                        callingId={r.calling_id}
                        upcomingSacramentMeetings={sacramentMeetings}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </main>
  );
}
