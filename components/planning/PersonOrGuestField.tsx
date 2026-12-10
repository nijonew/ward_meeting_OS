import { useRef, useState } from "react";
import type { PersonOption } from "@/lib/data/people";

const inputClass = "w-full rounded border border-rule bg-surface px-2 py-1";
const MAX_SUGGESTIONS = 20;

/**
 * One write-in-capable field for a person_role element that also
 * allows a guest who isn't in `people` at all -- replaces the old
 * "pick a person, OR type a separate guest name in its own field"
 * pair (two visible inputs) with a single field: pick a suggestion,
 * or just type any name and leave it as free text (2026-12-09, the
 * user's own request to remove the separate guest fields for
 * Chorister/Organist and have "a write-in option in the
 * fields/dropdowns" instead).
 *
 * Submits exactly one of `personField`/`guestField` -- never both --
 * so the save action's existing "role::<key>::person_id"/
 * "::guest_name" parsing needs no change: picking a suggestion clears
 * the guest value, typing anything that isn't a picked suggestion
 * clears the person id and submits the typed text as a guest name.
 * Clearing the field entirely submits neither (unassigned).
 */
export function PersonOrGuestField({
  label, personField, guestField, personValue, guestValue, people,
}: {
  label: string;
  personField: string;
  guestField: string;
  personValue: string;
  guestValue: string;
  people: PersonOption[];
}) {
  const initialPerson = personValue ? people.find((p) => p.id === personValue) : undefined;
  // A person who's still assigned but fell out of the eligible list
  // (e.g. a calling change since) has no real name to show here --
  // same "Current assignment" placeholder PersonField already uses for
  // this -- but the hidden personField below still carries the real
  // id, so an untouched field keeps the real assignment on save.
  const initialText = initialPerson ? initialPerson.name : personValue ? "Current assignment" : guestValue;

  const [text, setText] = useState(initialText);
  const [personId, setPersonId] = useState(personValue);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const matches = text.trim()
    ? people.filter((p) => p.name.toLowerCase().includes(text.trim().toLowerCase())).slice(0, MAX_SUGGESTIONS)
    : [];

  function pick(person: PersonOption) {
    setPersonId(person.id);
    setText(person.name);
    setOpen(false);
  }

  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <div ref={boxRef} className="relative">
        <input type="hidden" name={personField} value={personId} />
        <input type="hidden" name={guestField} value={personId ? "" : text.trim()} />
        <input
          className={inputClass}
          value={text}
          placeholder="Choose a person or type a name"
          onChange={(e) => {
            setText(e.target.value);
            setPersonId("");
            setOpen(true);
            setHighlighted(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 0)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              // A bare text input submits its enclosing <form> by
              // default on Enter -- this always sits inside this
              // page's own "Save All Changes" form.
              e.preventDefault();
              if (open && matches[highlighted]) pick(matches[highlighted]);
              else setOpen(false);
            } else if (e.key === "Escape") {
              setOpen(false);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setHighlighted((h) => Math.min(h + 1, matches.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlighted((h) => Math.max(h - 1, 0));
            }
          }}
        />
        {open && matches.length > 0 && (
          <div className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded border border-rule bg-surface shadow-lg">
            {matches.map((p, i) => (
              <button
                key={p.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(p);
                }}
                onMouseEnter={() => setHighlighted(i)}
                className={`block w-full truncate px-2 py-1 text-left ${i === highlighted ? "bg-accent-soft" : "hover:bg-accent-soft"}`}
              >
                {p.name}
              </button>
            ))}
          </div>
        )}
      </div>
    </label>
  );
}
