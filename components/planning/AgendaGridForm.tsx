"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useActionState, useEffect, useState, type ReactNode } from "react";
import { saveAgendaGrid } from "@/app/meetings/[id]/agenda-actions";
import { FIELD_SEPARATOR, type AgendaRow } from "@/lib/data/agenda-rows";
import type { PersonOption } from "@/lib/data/people";
import type { HymnalIndexEntry } from "@/lib/data/hymnal-shared";
import {
  useHymnTitleLiveFill,
  HYMN_LINK_ENABLED_CLASS,
  HYMN_LINK_DISABLED_CLASS,
} from "@/lib/hooks/use-hymn-title-live-fill";
import { resolveHymnUrl } from "@/lib/data/hymnal-shared";
import { SpeakerPersonOrGuestField } from "@/components/planning/SpeakerPersonOrGuestField";
import { SearchableSelect } from "@/components/SearchableSelect";

// Dynamically imported (2026-11-14, pre-launch performance pass) --
// both pull in @dnd-kit/core/sortable/utilities for their own Move
// Up/Down drag handles, which otherwise gets hoisted into the JS
// chunk shared by every page, including ones that never render
// either field. Splitting them into their own on-demand chunks keeps
// that weight off routes that don't need it. No `ssr: false` -- this
// file is already a Client Component, and both fields are real
// agenda content (not a decorative widget), so skipping SSR would
// just mean a visible pop-in on first paint for no real benefit.
const WardBusinessField = dynamic(() =>
  import("@/components/planning/WardBusinessField").then((mod) => mod.WardBusinessField),
);
const AnnouncementsField = dynamic(() =>
  import("@/components/planning/AnnouncementsField").then((mod) => mod.AnnouncementsField),
);
const ReviewAnnouncementsField = dynamic(() =>
  import("@/components/planning/ReviewAnnouncementsField").then((mod) => mod.ReviewAnnouncementsField),
);

const initialState: { error?: string; success?: boolean } = {};
const INPUT = "w-full rounded border border-rule bg-paper px-2 py-1.5 text-sm text-ink";

function PersonSelect({
  name,
  people,
  allPeople,
  defaultValue,
  callingsByPersonId,
  onDirty,
}: {
  name: string;
  people: PersonOption[];
  /** The full active-people list, used only to resolve a real name for
   *  `defaultValue` when it's not already in `people` -- see the
   *  option-building logic below. */
  allPeople: PersonOption[];
  defaultValue: string;
  /** Every active person's current calling(s), by id (2026-11-21, the
   *  same search-by-more-than-one-thing trick already given to Calling
   *  Planning's own Calling field) -- folded into each option's own
   *  search text below ("<Person> - <Calling>"), so typing a calling
   *  name (e.g. "bishop") finds whoever holds it. The resting box still
   *  shows just the plain name, via SearchableSelect's `displayName`. */
  callingsByPersonId?: Record<string, string>;
  /** See PersonCombobox's own doc comment -- a React-state-driven
   *  value change here fires no native `change` event for this grid's
   *  wrapping `<form onChange=...>` to catch. */
  onDirty?: () => void;
}) {
  // Always keep the currently-assigned person selectable even if a
  // calling change since makes them no longer "eligible" for this
  // specific role (2026-10-30, same fix as AssignmentGridForm.tsx's
  // own per-cell merge -- found while investigating the user's own
  // report: reassigning a calling made someone "not show up" in a
  // meeting they were actually still assigned to). Without this, a
  // plain <select> with no matching <option> for its own current
  // value silently falls back to "Unassigned" -- which then looks
  // exactly like the assignment is gone, and a later "Save All
  // Changes" would make that real: saveAgendaGrid deletes the
  // existing role row and only reinserts one if a person is actually
  // submitted, so an unassigned-looking field that was never really
  // unassigned gets permanently wiped on save. Shown as a plain name,
  // no "(no longer eligible)" qualifier -- the user's own follow-up,
  // right after this fix shipped: "we don't need that label."
  const options =
    defaultValue && !people.some((p) => p.id === defaultValue)
      ? [
          ...people,
          { id: defaultValue, name: allPeople.find((p) => p.id === defaultValue)?.name ?? "Unknown" },
        ]
      : people;

  // Swapped from a plain <select> to SearchableSelect, 2026-11-14 (the
  // user's own request: searchable, substring-matching person
  // pickers, not a native select's prefix-only typeahead) -- the
  // "always keep the currently-assigned person selectable" merge
  // above is unchanged, it's exactly what SearchableSelect's own
  // `options` list needs. Each option's own search text folds in its
  // current calling(s), when known (2026-11-21) -- `displayName` keeps
  // the resting box showing just the plain name either way.
  const searchOptions = options.map((p) => {
    const calling = callingsByPersonId?.[p.id];
    return calling ? { id: p.id, name: `${p.name} - ${calling}`, displayName: p.name } : p;
  });

  return (
    <SearchableSelect
      name={name}
      options={searchOptions}
      defaultValue={defaultValue}
      placeholder="Unassigned"
      onDirty={onDirty}
      className={INPUT}
    />
  );
}

/** Stake Business's yes/no toggle + conditional announcer field
 *  (2026-09-09) -- its own tiny stateful piece since the announcer
 *  input's visibility has to react to the checkbox client-side; nothing
 *  else on this grid needs that. The hidden fallback (same name, before
 *  the checkbox in the DOM) is what lets saveAgendaGrid tell "explicitly
 *  unchecked" apart from "field never submitted" -- an unchecked
 *  checkbox submits nothing on its own. */
function StakeBusinessCell({
  row,
}: {
  row: Extract<AgendaRow, { kind: "stake_business" }>;
}) {
  const [hasStakeBusiness, setHasStakeBusiness] = useState(row.hasStakeBusiness);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-1.5 text-sm text-ink">
        <input type="hidden" name={row.toggleField} value="" />
        <input
          type="checkbox"
          name={row.toggleField}
          defaultChecked={row.hasStakeBusiness}
          onChange={(e) => setHasStakeBusiness(e.target.checked)}
        />
        Stake Business this week
      </label>
      {hasStakeBusiness && (
        <input
          type="text"
          name={row.announcerField}
          defaultValue={row.announcerValue}
          placeholder="Who's announcing"
          className={`${INPUT} sm:w-56`}
        />
      )}
    </div>
  );
}

/**
 * Hymn number + title, wired so typing a number live-fills the title
 * from Music Reference (2026-10-03, the user's own request: "If I put
 * in a hymn number please then pre-fill the name next to it with the
 * associated hymn"). Both inputs stay uncontrolled -- see
 * useHymnTitleLiveFill (lib/hooks/use-hymn-title-live-fill.ts) for how
 * the title's live DOM value is kept in sync without ever overwriting a
 * title someone typed in themselves. A "C" prefix means Children's
 * Songbook (resolveHymnTitle, lib/data/hymnal-shared.ts) -- anything
 * else matches across the 1985 Hymnal and Hymns for Home and Church,
 * which never overlap each other by number.
 *
 * **Gained a "Go to Hymn" link, 2026-11-28** (the user's own request:
 * "Is there a way to add a 'Go to Hymn' link next to the hymn field in
 * the planning view... and make it dynamic to the hymn as it
 * changes?"). Its *initial* state is resolved here, server-data-driven
 * like the title's own `defaultValue` (`resolveHymnUrl` against the
 * row's already-saved number); `useHymnTitleLiveFill`'s `linkRef` then
 * keeps it in sync with every later keystroke, same mechanism as the
 * title. Shown disabled (muted, not clickable) rather than hidden
 * entirely when nothing resolves, so the field never jumps around as
 * someone types a number mid-match. */
function MusicCell({
  row,
  hymnalIndex,
}: {
  row: Extract<AgendaRow, { kind: "music" }>;
  hymnalIndex: HymnalIndexEntry[];
}) {
  const { titleRef, linkRef, onNumberChange } = useHymnTitleLiveFill(hymnalIndex);
  const initialUrl = resolveHymnUrl(row.numberValue, hymnalIndex);

  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
      <input
        type="text"
        name={row.numberField}
        defaultValue={row.numberValue}
        placeholder="# or C#"
        className={`${INPUT} sm:w-16`}
        onChange={(e) => onNumberChange(e.target.value)}
      />
      <input
        ref={titleRef}
        type="text"
        name={row.titleField}
        defaultValue={row.titleValue}
        placeholder="Hymn or piece title"
        className={INPUT}
      />
      {row.showPerformer && (
        <input
          type="text"
          name={row.performerField}
          defaultValue={row.performerValue}
          placeholder="Performer"
          className={`${INPUT} sm:w-40`}
        />
      )}
      <a
        ref={linkRef}
        href={initialUrl ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
        aria-disabled={initialUrl ? undefined : true}
        className={`whitespace-nowrap text-xs underline ${initialUrl ? HYMN_LINK_ENABLED_CLASS : HYMN_LINK_DISABLED_CLASS}`}
      >
        Go to Hymn
      </a>
    </div>
  );
}

/**
 * Visiting Authorities: a dynamic number of person-or-guest rows, a "+"
 * to add another (2026-10-03, the user's own request: "much like the
 * other dropdowns on the page, but with a + button underneath the
 * dropdown to add a second row for another visiting authority
 * continuously" -- reversing this element's first pass as its own
 * separate management page). The row count lives entirely in this
 * component's own React state -- adding/removing a row never touches
 * the server; everything saves together with the rest of the grid on
 * the next "Save All Changes," same as every other field here. Field
 * names are indexed by position (`<fieldPrefix>::<n>::person_id` /
 * `::guest_name`, see SpeakerPersonOrGuestField's own field-name props)
 * -- saveAgendaGrid collects every row under the prefix, drops
 * genuinely blank ones, and replaces the meeting's whole
 * sacrament_visiting_authorities list with what's left, rather than
 * diffing row by row.
 *
 * "Remove" only ever drops the trailing row, not an arbitrary one in
 * the middle -- these are uncontrolled inputs (defaultValue-based, like
 * every other field in this grid), so reordering/reindexing an
 * arbitrary removal correctly would need controlled state this
 * component otherwise has no reason to carry. To drop a row that isn't
 * last, just clear its own selection -- a blank row is dropped at save
 * time the same as if it had never been added.
 *
 * `onDirty` is called directly on add/remove, since neither is a
 * native form-control change the surrounding `<form>`'s own `onChange`
 * would otherwise catch.
 */
function VisitingAuthoritiesField({
  row,
  allPeople,
  callingsByPersonId,
  onDirty,
}: {
  row: Extract<AgendaRow, { kind: "visiting_authorities" }>;
  allPeople: PersonOption[];
  callingsByPersonId?: Record<string, string>;
  onDirty: () => void;
}) {
  const [rowCount, setRowCount] = useState(Math.max(row.rows.length, 1));

  const addRow = () => {
    setRowCount((n) => n + 1);
    onDirty();
  };
  const removeLastRow = () => {
    setRowCount((n) => Math.max(n - 1, 1));
    onDirty();
  };

  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: rowCount }, (_, i) => {
        const existing = row.rows[i];
        return (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <SpeakerPersonOrGuestField
              people={row.eligiblePeople}
              allPeople={allPeople}
              callingsByPersonId={callingsByPersonId}
              defaultPersonId={existing?.personId ?? ""}
              defaultGuestName={existing?.guestName ?? ""}
              personFieldName={`${row.fieldPrefix}${FIELD_SEPARATOR}${i}${FIELD_SEPARATOR}person_id`}
              guestFieldName={`${row.fieldPrefix}${FIELD_SEPARATOR}${i}${FIELD_SEPARATOR}guest_name`}
              personPlaceholder="Choose a visiting authority"
              guestToggleLabel="Write in a name instead"
              personToggleLabel="Choose from the list instead"
              onDirty={onDirty}
            />
            {rowCount > 1 && i === rowCount - 1 && (
              <button type="button" onClick={removeLastRow} className="text-xs text-danger/70 hover:text-danger">
                Remove
              </button>
            )}
          </div>
        );
      })}
      <button type="button" onClick={addRow} className="w-fit text-xs text-ink-muted underline hover:text-ink">
        + Add another
      </button>
    </div>
  );
}

/**
 * The agenda itself, as an editable grid -- built 2026-09-09 from the
 * user's own spreadsheet agenda: "I want them to also be more
 * agenda-like. single line for each element with a field that can be
 * edited after being pre-filled." Label on the left, that element's
 * pre-filled value on the right, in the meeting's own agenda order,
 * with one "Save All Changes" button for the whole page -- the same
 * dirty-tracking/save-feedback pattern as the Assignment Rotations,
 * Teaching Calendar, and Calling Planning grids.
 *
 * Every row's field names come from buildAgendaRows
 * (lib/data/agenda-rows.ts) and are parsed back apart by saveAgendaGrid,
 * so this component never needs to know which table anything lives in
 * -- it just renders inputs for whatever rows it's handed. `people` is
 * the fallback list for kinds with no calling-based restriction of
 * their own (speaker/text/person_and_text rows); `person` and
 * `recognize_music` rows carry their own already-restricted
 * `eligiblePeople` list instead (2026-09-09: "all dropdowns should
 * follow the rules for the field by calling").
 *
 * `formId`/`hideActions`/`onDirtyChange`/`onStateChange` (2026-09-10)
 * exist for exactly one caller: Sacrament Meeting's planning page
 * renders two of these (split around Teaching Program, which can't
 * share a `<form>` with either -- see agenda-rows.ts's file comment)
 * but the user wants one combined "Save All Changes" button for both
 * rather than two separate ones. When `hideActions` is set, this
 * component still owns a real `<form>` and its own `useActionState`
 * submission (native `form.requestSubmit()`, called externally via
 * `formId`, still triggers it exactly like a real click would) -- it
 * just doesn't render its own button/feedback, reporting dirty/pending/
 * result up through the two callbacks instead so a parent wrapping
 * *two* of these can combine them into one button and one status line.
 * Every other caller (non-Sacrament meeting types, which only ever
 * render one of these) is unaffected -- these props are all optional
 * and default to the original all-in-one-component behavior.
 */
export function AgendaGridForm({
  meetingId,
  roleTable,
  rows,
  people,
  callingsByPersonId,
  hymnalIndex,
  formId,
  hideActions,
  onDirtyChange,
  onStateChange,
  footer,
}: {
  meetingId: string;
  roleTable: "sacrament_assignments" | "bishopric_assignments";
  rows: AgendaRow[];
  people: PersonOption[];
  /** Every active person's current calling(s), by id (2026-11-21) --
   *  see PersonSelect's own doc comment above. Threaded down to every
   *  person picker on this grid (PersonSelect, SpeakerPersonOrGuestField)
   *  so each one can search by calling too. */
  callingsByPersonId?: Record<string, string>;
  hymnalIndex: HymnalIndexEntry[];
  formId?: string;
  hideActions?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onStateChange?: (state: { error?: string; success?: boolean }, pending: boolean) => void;
  /** Rendered inside this form, after the grid and before the Save
   *  button -- Sacrament Meeting's "ready for public" checkbox
   *  (2026-10-04) is the first use, passed in by the closing grid half
   *  specifically so it submits with the same "Save All Changes"
   *  click rather than needing a button of its own. */
  footer?: ReactNode;
}) {
  const boundSave = saveAgendaGrid.bind(null, meetingId, roleTable);
  const [state, formAction, pending] = useActionState(boundSave, initialState);
  const [dirty, setDirty] = useState(false);

  // Reset "dirty" the moment a save completes -- adjusting state during
  // render rather than in an effect, matching every other grid here.
  const [lastHandledState, setLastHandledState] = useState(state);
  if (state !== lastHandledState) {
    setLastHandledState(state);
    if (state.success && dirty) setDirty(false);
  }

  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  useEffect(() => onStateChange?.(state, pending), [state, pending, onStateChange]);

  return (
    <form id={formId} action={formAction} onChange={() => setDirty(true)}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <tbody>
            {rows.map((row) => {
              if (row.kind === "banner") {
                return (
                  <tr key={row.id} className="border-t border-rule/60">
                    <td colSpan={2} className="px-2 py-2 text-center">
                      <span className="font-display text-sm italic text-ink">{row.label}</span>
                      {row.note && <span className="ml-2 text-xs text-ink-muted/60">{row.note}</span>}
                      {row.href && (
                        <Link href={row.href} className="ml-2 text-xs text-ink-muted underline hover:text-ink">
                          Manage &rarr;
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              }

              if (row.kind === "section") {
                return (
                  <tr key={row.id} className="border-t-2 border-rule">
                    <td colSpan={2} className="px-2 pb-1 pt-4">
                      <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted/70">
                        {row.label}
                      </span>
                    </td>
                  </tr>
                );
              }

              if (row.kind === "ward_business") {
                return (
                  <tr key={row.id} className="border-t border-rule/60 align-top">
                    <th scope="row" className="w-40 px-2 py-2 text-left align-top font-display text-sm font-normal text-ink sm:w-48">
                      {row.label}
                    </th>
                    <td className="px-2 py-1.5">
                      <WardBusinessField
                        meetingId={meetingId}
                        items={row.items}
                        callableCallings={row.callableCallings}
                        callableReleases={row.callableReleases}
                        callableRabnm={row.callableRabnm}
                        sectionOrder={row.sectionOrder}
                      />
                    </td>
                  </tr>
                );
              }

              if (row.kind === "announcements") {
                return (
                  <tr key={row.id} className="border-t border-rule/60 align-top">
                    <th scope="row" className="w-40 px-2 py-2 text-left align-top font-display text-sm font-normal text-ink sm:w-48">
                      {row.label}
                    </th>
                    <td className="px-2 py-1.5">
                      <AnnouncementsField meetingId={meetingId} plannedElementId={row.id} items={row.items} pullable={row.pullable} />
                    </td>
                  </tr>
                );
              }

              if (row.kind === "review_announcements") {
                return (
                  <tr key={row.id} className="border-t border-rule/60 align-top">
                    <th scope="row" className="w-40 px-2 py-2 text-left align-top font-display text-sm font-normal text-ink sm:w-48">
                      {row.label}
                    </th>
                    <td className="px-2 py-1.5">
                      <ReviewAnnouncementsField meetingId={meetingId} items={row.items} />
                    </td>
                  </tr>
                );
              }

              if (row.kind === "previous_meeting_minutes") {
                return (
                  <tr key={row.id} className="border-t border-rule/60 align-top">
                    <th scope="row" className="w-40 px-2 py-2 text-left align-top font-display text-sm font-normal text-ink sm:w-48">
                      {row.label}
                    </th>
                    <td className="px-2 py-1.5">
                      {row.minutes ? (
                        <p className="whitespace-pre-wrap text-sm text-ink">{row.minutes.text}</p>
                      ) : (
                        <p className="text-sm text-ink-muted/50">None</p>
                      )}
                    </td>
                  </tr>
                );
              }

              return (
                <tr key={row.id} className="border-t border-rule/60 align-top">
                  <th
                    scope="row"
                    className="w-40 px-2 py-2 text-left align-middle font-display text-sm font-normal text-ink sm:w-48"
                  >
                    {row.label}
                  </th>
                  <td className="px-2 py-1.5">
                    {row.kind === "person" && (
                      <PersonSelect
                        name={row.field}
                        people={row.eligiblePeople}
                        allPeople={people}
                        defaultValue={row.value}
                        callingsByPersonId={callingsByPersonId}
                        onDirty={() => setDirty(true)}
                      />
                    )}

                    {row.kind === "text" && (
                      <input
                        type="text"
                        name={row.field}
                        defaultValue={row.value}
                        placeholder={row.placeholder}
                        className={INPUT}
                      />
                    )}

                    {row.kind === "person_text" && (
                      <div className="flex flex-col gap-1.5 sm:flex-row">
                        <div className="sm:w-1/2">
                          <PersonSelect
                            name={row.personField}
                            people={people}
                            allPeople={people}
                            defaultValue={row.personValue}
                            callingsByPersonId={callingsByPersonId}
                            onDirty={() => setDirty(true)}
                          />
                        </div>
                        <input
                          type="text"
                          name={row.textField}
                          defaultValue={row.textValue}
                          placeholder="Notes"
                          className={`${INPUT} sm:w-1/2`}
                        />
                      </div>
                    )}

                    {row.kind === "music" && <MusicCell row={row} hymnalIndex={hymnalIndex} />}

                    {row.kind === "speaker" && (
                      <div className="flex flex-col gap-1.5 sm:flex-row">
                        <div className="sm:w-1/2">
                          <PersonSelect
                            name={row.personField}
                            people={people}
                            allPeople={people}
                            defaultValue={row.personValue}
                            callingsByPersonId={callingsByPersonId}
                            onDirty={() => setDirty(true)}
                          />
                        </div>
                        <input
                          type="text"
                          name={row.guestField}
                          defaultValue={row.guestValue}
                          placeholder="Guest name"
                          className={`${INPUT} sm:w-40`}
                        />
                        <input
                          type="text"
                          name={row.topicField}
                          defaultValue={row.topicValue}
                          placeholder="Topic"
                          className={INPUT}
                        />
                      </div>
                    )}

                    {row.kind === "recognize_music" && (
                      <div className="flex flex-col gap-1.5 sm:flex-row">
                        <div className="sm:w-1/2">
                          <label className="block text-[10px] uppercase tracking-wider text-ink-muted/60">
                            Chorister
                          </label>
                          <SpeakerPersonOrGuestField
                            key={`${row.choristerValue}::${row.choristerGuestValue}`}
                            people={row.choristerEligible}
                            allPeople={people}
                            callingsByPersonId={callingsByPersonId}
                            defaultPersonId={row.choristerValue}
                            defaultGuestName={row.choristerGuestValue}
                            personFieldName={row.choristerPersonField}
                            guestFieldName={row.choristerGuestField}
                            personPlaceholder="Choose chorister"
                            guestPlaceholder="Guest chorister name"
                            guestToggleLabel="Guest chorister instead"
                            onDirty={() => setDirty(true)}
                          />
                        </div>
                        <div className="sm:w-1/2">
                          <label className="block text-[10px] uppercase tracking-wider text-ink-muted/60">
                            Organist
                          </label>
                          <SpeakerPersonOrGuestField
                            key={`${row.organistValue}::${row.organistGuestValue}`}
                            people={row.organistEligible}
                            allPeople={people}
                            callingsByPersonId={callingsByPersonId}
                            defaultPersonId={row.organistValue}
                            defaultGuestName={row.organistGuestValue}
                            personFieldName={row.organistPersonField}
                            guestFieldName={row.organistGuestField}
                            personPlaceholder="Choose organist"
                            guestPlaceholder="Guest organist name"
                            guestToggleLabel="Guest organist instead"
                            onDirty={() => setDirty(true)}
                          />
                        </div>
                      </div>
                    )}

                    {row.kind === "stake_business" && <StakeBusinessCell row={row} />}

                    {row.kind === "visiting_authorities" && (
                      <VisitingAuthoritiesField
                        row={row}
                        allPeople={people}
                        callingsByPersonId={callingsByPersonId}
                        onDirty={() => setDirty(true)}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {footer}

      {!hideActions && (
        <div className="mt-4 flex items-center gap-3">
          <button
            type="submit"
            disabled={!dirty || pending}
            className="rounded bg-accent px-4 py-2 text-sm font-medium text-paper transition-colors hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-40"
          >
            {pending ? "Saving..." : "Save All Changes"}
          </button>
          {state.error && <p className="text-sm text-danger">{state.error}</p>}
          {!pending && !dirty && state.success && !state.error && <p className="text-sm text-success">Saved.</p>}
        </div>
      )}
    </form>
  );
}
