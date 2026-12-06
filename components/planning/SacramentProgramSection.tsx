"use client";

import { useActionState, useTransition } from "react";
import {
  addProgramItem,
  removeProgramItem,
  setProgramItemOrder,
  saveProgramSpeaker,
  saveProgramMusic,
  type SaveActionResult,
} from "@/app/meetings/[id]/speakers-music-actions";
import { DragReorderGroup } from "@/components/drag-reorder/DragReorderGroup";
import { DragHandle } from "@/components/drag-reorder/DragHandle";
import { useSortableRow } from "@/lib/hooks/use-sortable-row";
import { useReorderAction } from "@/lib/hooks/use-reorder-action";
import { allProgramItemOptions, type ResolvedProgramItem } from "@/lib/data/sacrament-program-shared";
import { SpeakerPersonOrGuestField } from "@/components/planning/SpeakerPersonOrGuestField";
import { resolveHymnUrl, type HymnalIndexEntry } from "@/lib/data/hymnal-shared";
import {
  useHymnTitleLiveFill,
  HYMN_LINK_ENABLED_CLASS,
  HYMN_LINK_DISABLED_CLASS,
} from "@/lib/hooks/use-hymn-title-live-fill";
import type { PersonOption } from "@/lib/data/people";

const INPUT = "rounded border border-rule bg-paper px-3 py-2 text-sm text-ink";
const initialSaveState: SaveActionResult = {};

function ItemRow({
  item,
  meetingId,
  people,
  callingsByPersonId,
  hymnalIndex,
}: {
  item: ResolvedProgramItem;
  meetingId: string;
  people: PersonOption[];
  callingsByPersonId?: Record<string, string>;
  hymnalIndex: HymnalIndexEntry[];
}) {
  // Live hymn-title pre-fill for Intermediate Hymn (2026-10-03, the
  // user's own request) -- see lib/hooks/use-hymn-title-live-fill.ts for
  // the shared logic. Declared unconditionally (rules of hooks) even
  // though it's only used by the intermediate_hymn branch below.
  // `linkRef` (2026-11-28) does the same for a "Go to Hymn" link --
  // see MusicCell's own doc comment in AgendaGridForm.tsx for the full
  // reasoning, shared verbatim here.
  const {
    titleRef: hymnTitleRef,
    linkRef: hymnLinkRef,
    onNumberChange: onHymnNumberChange,
  } = useHymnTitleLiveFill(hymnalIndex);
  const initialHymnUrl = item.kind === "intermediate_hymn" ? resolveHymnUrl(item.hymnNumber, hymnalIndex) : null;
  const [removing, startRemove] = useTransition();
  const { rowProps, handleProps } = useSortableRow(item.id);

  const remove = () => {
    if (!window.confirm(`Remove ${item.label}?`)) return;
    startRemove(async () => {
      await removeProgramItem(item.id, meetingId);
    });
  };

  // `useActionState` rather than a bare async form action (2026-10-03,
  // the user's own report: a saved speaker "did not stay populated...
  // the field became as if nothing was entered") -- React automatically
  // resets an uncontrolled form once a plain-function action completes,
  // which blanked these fields back to their mount-time defaultValue
  // right after every successful save, even though the save itself
  // worked fine (resolveProgramItems/Conducting both showed the real
  // saved value -- only this form's own display was wrong). A
  // useActionState-bound action doesn't get that auto-reset.
  //
  // **Recurred 2026-10-07** ("the recently-added speaker is not
  // staying in the form again... worked for a while and has now
  // stopped working again"). useActionState prevents the reset, but it
  // never fixed the other half of the same underlying problem: every
  // field here is still `defaultValue`-based (uncontrolled), and
  // `ItemRow` keeps the exact same React instance across a save (keyed
  // on `item.id`, which never changes). React only ever applies
  // `defaultValue` once, at first mount -- a freshly-added item mounts
  // with nothing picked, and after the first real save, the newly
  // revalidated `item.personId`/`guestName` arrives as a new prop that
  // an already-mounted uncontrolled field simply never syncs to.
  // Editing an *existing* speaker often looked fine only because its
  // original mount-time default already matched. `personFieldKey`
  // forces `SpeakerPersonOrGuestField` to remount (fresh defaults,
  // freshly recomputed `showGuest`) whenever the saved value actually
  // changes, instead of reusing a stale instance.
  const personFieldKey = `${item.personId}::${item.guestName}`;
  const speakerTable = item.kind === "youth_speaker" ? "sacrament_speakers_youth" : "sacrament_speakers_adults";
  const [speakerState, saveSpeakerAction, speakerPending] = useActionState(
    saveProgramSpeaker.bind(null, meetingId, speakerTable, item.itemKey),
    initialSaveState
  );
  const [musicState, saveMusicAction, musicPending] = useActionState(
    saveProgramMusic.bind(null, meetingId, item.kind as "musical_number" | "intermediate_hymn", item.itemKey),
    initialSaveState
  );

  return (
    <li {...rowProps} className="rounded border border-rule/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <DragHandle {...handleProps} />
          {/* Primary Program renders as a single centered line with no
           *  label heading above it (2026-10-24, the user's own request
           *  after seeing the first pass: "without a section heading
           *  'primary program' and then again 'Primary program. Nothing
           *  to Fill in.'... just a line of text centered on the page") --
           *  every other kind keeps its small-caps label. */}
          {item.kind !== "primary_program" && (
            <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted/70">{item.label}</span>
          )}
        </span>
        <button type="button" onClick={remove} disabled={removing} className="text-xs text-danger/70 hover:text-danger disabled:opacity-30">
          Remove
        </button>
      </div>

      {(item.kind === "speaker" || item.kind === "youth_speaker") && (
        <form action={saveSpeakerAction} className="mt-2 flex flex-wrap items-center gap-2">
          <SpeakerPersonOrGuestField
            key={personFieldKey}
            people={people}
            allPeople={people}
            callingsByPersonId={callingsByPersonId}
            defaultPersonId={item.personId}
            defaultGuestName={item.guestName}
          />
          <button
            type="submit"
            disabled={speakerPending}
            className="rounded bg-accent px-3 py-1.5 text-xs font-medium text-paper transition-colors hover:bg-accent-deep disabled:opacity-50"
          >
            {speakerPending ? "Saving..." : "Save"}
          </button>
          {speakerState?.error && <p className="text-xs text-danger">{speakerState.error}</p>}
          {!speakerPending && speakerState?.success && <p className="text-xs text-success">Saved.</p>}
        </form>
      )}

      {item.kind === "musical_number" && (
        // Keyed on its own saved fields -- same remount-on-change fix as
        // the speaker form above, same underlying risk (uncontrolled
        // defaultValue inputs on a React instance that survives a save).
        <form
          key={`${item.title}::${item.performer}::${item.accompanistId}`}
          action={saveMusicAction}
          className="mt-2 flex flex-wrap items-center gap-2"
        >
          <input type="text" name="piece_name" defaultValue={item.title} placeholder="Title" className={INPUT} />
          <input type="text" name="performer" defaultValue={item.performer} placeholder="Individual or group name" className={INPUT} />
          <select name="accompanist_id" defaultValue={item.accompanistId} className={INPUT}>
            <option value="">Accompanist</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={musicPending}
            className="rounded bg-accent px-3 py-1.5 text-xs font-medium text-paper transition-colors hover:bg-accent-deep disabled:opacity-50"
          >
            {musicPending ? "Saving..." : "Save"}
          </button>
          {musicState?.error && <p className="text-xs text-danger">{musicState.error}</p>}
          {!musicPending && musicState?.success && <p className="text-xs text-success">Saved.</p>}
        </form>
      )}

      {item.kind === "intermediate_hymn" && (
        // Same remount-on-change fix as the speaker/musical-number forms
        // above.
        <form
          key={`${item.hymnNumber}::${item.title}`}
          action={saveMusicAction}
          className="mt-2 flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            name="hymn_number"
            defaultValue={item.hymnNumber}
            placeholder="# or C#"
            className={`${INPUT} w-16`}
            onChange={(e) => onHymnNumberChange(e.target.value)}
          />
          <input
            ref={hymnTitleRef}
            type="text"
            name="piece_name"
            defaultValue={item.title}
            placeholder="Hymn title"
            className={INPUT}
          />
          <a
            ref={hymnLinkRef}
            href={initialHymnUrl ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={initialHymnUrl ? undefined : true}
            className={`whitespace-nowrap text-xs underline ${initialHymnUrl ? HYMN_LINK_ENABLED_CLASS : HYMN_LINK_DISABLED_CLASS}`}
          >
            Go to Hymn
          </a>
          <button
            type="submit"
            disabled={musicPending}
            className="rounded bg-accent px-3 py-1.5 text-xs font-medium text-paper transition-colors hover:bg-accent-deep disabled:opacity-50"
          >
            {musicPending ? "Saving..." : "Save"}
          </button>
          {musicState?.error && <p className="text-xs text-danger">{musicState.error}</p>}
          {!musicPending && musicState?.success && <p className="text-xs text-success">Saved.</p>}
        </form>
      )}

      {item.kind === "primary_program" && (
        <p className="mt-2 text-center text-sm text-ink">Presentation of the Primary Program.</p>
      )}
    </li>
  );
}

/**
 * The Speakers & Music portion of Sacrament Meeting -- built 2026-09-09
 * as its own freely add/remove/reorderable list ("the speakers and
 * music portion of the meeting should have a dynamic number of
 * elements where elements can be added or removed"), then moved
 * inline into the main planning page 2026-09-10 per the user's
 * follow-up ("I would like to move the speaker/music management items
 * directly into the agenda rather than by link"). Rendered directly in
 * the flow of the agenda, between the two `AgendaGridForm` halves
 * (app/meetings/[id]/planning/page.tsx splits the agenda in two right
 * where this belongs) -- each item's own add/remove/save controls are
 * real `<form>`s, siblings of (not descendants of) the surrounding
 * grid forms, so nothing here hits HTML's "no nested forms" rule the
 * way embedding this *inside* one of those grids' own `<form>` would.
 * Ward Business/RABNM still lives on its own separate page -- only
 * Speakers & Music moved back inline, per this specific request. The
 * "Teaching Program" section heading itself is rendered by the page,
 * immediately above this component -- one of the meeting's four named
 * sections (Opening, Administration of the Sacrament, Teaching
 * Program, Closing; 2026-09-10, also the user's own request), not
 * something specific to this component.
 */
export function SacramentProgramSection({
  meetingId,
  items,
  people,
  callingsByPersonId,
  hymnalIndex,
}: {
  meetingId: string;
  items: ResolvedProgramItem[];
  people: PersonOption[];
  /** Every active person's current calling(s), by id -- see
   *  AgendaGridForm.tsx's own doc comment. */
  callingsByPersonId?: Record<string, string>;
  hymnalIndex: HymnalIndexEntry[];
}) {
  const [adding, startAdd] = useTransition();
  const byId = new Map(items.map((item) => [item.id, item]));
  const { onReorder, error: reorderError } = useReorderAction((orderedIds) => setProgramItemOrder(meetingId, items.map((item) => item.id), orderedIds));
  const usedKeys = new Set(items.map((i) => i.itemKey.startsWith("intermediate_hymn") ? "intermediate_hymn" : i.itemKey));
  // Intermediate Hymn's own dropdown option stays available even after
  // one's been added (it can repeat, auto-numbered) -- everything else
  // (numbered slots, and the one-shot Testimony) drops out once used.
  const available = allProgramItemOptions().filter((o) => o.key === "intermediate_hymn" || !usedKeys.has(o.key));

  const add = (formData: FormData) => {
    const itemKey = String(formData.get("item_key") ?? "");
    if (!itemKey) return;
    startAdd(async () => {
      await addProgramItem(meetingId, itemKey);
    });
  };

  return (
    <div className="mt-2">
      {items.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">Nothing added yet.</p>
      ) : (
        <DragReorderGroup ids={items.map((item) => item.id)} onReorder={onReorder}>
          {(orderedIds) => (
            <ul className="mt-4 flex flex-col gap-2">
              {orderedIds.map((id) => {
                const item = byId.get(id);
                return item ? (
                  <ItemRow
                    key={id}
                    item={item}
                    meetingId={meetingId}
                    people={people}
                    callingsByPersonId={callingsByPersonId}
                    hymnalIndex={hymnalIndex}
                  />
                ) : null;
              })}
            </ul>
          )}
        </DragReorderGroup>
      )}
      {reorderError && <p className="mt-1 text-xs text-danger">{reorderError}</p>}

      {available.length > 0 && (
        <form action={add} className="mt-4 flex flex-wrap items-center gap-2 border-t border-rule/60 pt-4">
          <select name="item_key" defaultValue="" className={INPUT} disabled={adding}>
            <option value="" disabled>
              Choose what to add&hellip;
            </option>
            {available.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={adding}
            className="rounded bg-accent px-4 py-2 text-sm font-medium text-paper transition-colors hover:bg-accent-deep disabled:opacity-50"
          >
            {adding ? "Adding..." : "Add"}
          </button>
        </form>
      )}
    </div>
  );
}
