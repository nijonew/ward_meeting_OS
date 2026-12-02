"use client";

import { useState } from "react";
import type { PersonOption } from "@/lib/data/people";

/**
 * A spreadsheet-style "data validation" multi-select: shows only the
 * people actually selected, as removable chips, plus a plain
 * single-choice dropdown to add one more -- no Ctrl/Cmd-click required.
 * Replaces a native <select multiple> (2026-09-08, the user's own
 * feedback: "is there a way to do multi-add without having to do a
 * cntrl click... only showing what is selected, not the selection
 * list").
 *
 * Renders its own hidden <input>s under `name` so the surrounding
 * <form> collects every selected id exactly like a native multi-select
 * would (formData.getAll(name) on submit) -- always includes one
 * blank-value hidden input too, so "remove every candidate" still
 * submits the field as an explicit empty list rather than omitting it
 * entirely (see saveCallingPlanningGrid's own comment on why that
 * matters).
 *
 * Uncontrolled-by-parent, like every other field in this grid: `value`
 * only seeds the initial selection (its own useState), so an in-progress
 * edit here isn't reset when a sibling field's edit re-renders the row.
 * `onDirty` is called directly on every add/remove instead of relying
 * on the form's own onChange bubbling, since adding/removing a hidden
 * input via React state doesn't fire a native change event the form
 * would otherwise catch.
 */
export function MultiPersonSelect({
  name,
  people,
  value,
  onDirty,
  onChange,
}: {
  name: string;
  people: PersonOption[];
  value: string[];
  onDirty: () => void;
  /** Called with the full new id list on every add/remove -- for a
   *  caller that keeps this field's value in its own React state
   *  rather than reading the hidden inputs at submit time. Needed by
   *  any virtualized grid, where a row scrolled out of view unmounts
   *  and takes those hidden inputs with it (added 2026-12-02 for
   *  CallingPlanningTable). Purely additive: the existing caller omits
   *  it and is unaffected. */
  onChange?: (ids: string[]) => void;
}) {
  const [selected, setSelected] = useState<string[]>(value);

  const selectedSet = new Set(selected);
  const available = people.filter((p) => !selectedSet.has(p.id));
  // Always one entry per selected id, even if it no longer resolves to
  // a real person (2026-10-30, found from the user's own report: a
  // stale id -- left over from a since-deleted person record, since
  // this array has no real database-enforced foreign key -- used to
  // just vanish from this list entirely with no way to see or remove
  // it, yet still silently submitted on every save). A real but
  // unresolvable id now renders as its own removable chip instead of
  // disappearing, so a stale reference like this is always fixable
  // right here going forward, not just via a one-time data cleanup.
  const selectedPeople = selected.map(
    (id): PersonOption => people.find((p) => p.id === id) ?? { id, name: "(missing person record)" }
  );

  const addPerson = (id: string) => {
    if (!id || selectedSet.has(id)) return;
    const next = [...selected, id];
    setSelected(next);
    onDirty();
    onChange?.(next);
  };

  const removePerson = (id: string) => {
    const next = selected.filter((pid) => pid !== id);
    setSelected(next);
    onDirty();
    onChange?.(next);
  };

  return (
    <div className="flex min-w-[10rem] flex-col gap-1.5">
      <input type="hidden" name={name} value="" />
      {selected.map((id) => (
        <input key={id} type="hidden" name={name} value={id} />
      ))}

      {selectedPeople.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {selectedPeople.map((p) => (
            <li
              key={p.id}
              className="flex items-center gap-1 rounded border border-rule bg-surface px-2 py-0.5 text-[11px] text-ink"
            >
              {p.name}
              <button
                type="button"
                onClick={() => removePerson(p.id)}
                aria-label={`Remove ${p.name}`}
                className="text-ink-muted hover:text-ink"
              >
                &times;
              </button>
            </li>
          ))}
        </ul>
      )}

      {available.length > 0 && (
        <select
          value=""
          onChange={(e) => addPerson(e.target.value)}
          className="rounded border border-rule bg-paper px-2 py-1 text-xs text-ink"
        >
          <option value="">+ Add candidate&hellip;</option>
          {available.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
