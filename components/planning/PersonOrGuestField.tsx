import { useRef, useState } from "react";
import type { PersonOption } from "@/lib/data/people";

const inputClass = "w-full rounded border border-rule bg-surface px-2 py-2";

/**
 * The one person picker: scroll the whole list, type to filter it, or
 * keep typing a name that isn't in the list and have it kept as a
 * write-in.
 *
 * Reworked 2026-12-09 on the user's report that these "are allowing
 * write ins but not dropping down for selection from ward members."
 * That was literally true -- matches were only ever computed when
 * something had been typed, so an untouched field offered nothing and
 * the list could not be browsed at all. The fix is `typed`: until the
 * user actually types, the query is empty and every person is shown,
 * which is the plain "drop down and scroll" case.
 *
 * The list is uncapped on purpose. Rendering this ward's full roster
 * (~430) measured 9.7ms, and filtering it costs 0.073ms per keystroke,
 * so the old 20-item cap bought nothing and made "scroll to find
 * someone" impossible past the first 20 names. Only one of these is
 * ever open at a time, so that is 430 nodes at worst.
 *
 * `guestField` is optional. With it, this submits exactly one of
 * `personField`/`guestField` -- never both -- so the save action's
 * existing "::person_id"/"::guest_name" parsing needs no change.
 * Without it there is nowhere to store a write-in (bishopric_assignments
 * has no guest_name column), so the field still scrolls and filters but
 * reverts to the current selection when what was typed matches nobody.
 */
export function PersonOrGuestField({
  label, personField, guestField, personValue, guestValue, people, className, required, inline, srOnlyLabel,
}: {
  label: string;
  personField: string;
  /** Omit where the underlying table has no guest column -- see above. */
  guestField?: string;
  personValue: string;
  guestValue?: string;
  people: PersonOption[];
  className?: string;
  /** Label beside the control rather than above it. For a row that already
   *  has its own furniture either side -- a drag handle and a Remove link --
   *  where stacking pushed the field onto a second line and left the title
   *  stranded on the handle's row (2026-12-10, the user's own request to put
   *  the speaker "at the same elevation as the grab handle and item title"). */
  inline?: boolean;
  /** Keep the label for screen readers but not on screen, for a field whose
   *  section heading already names it -- a "Visiting authority" label under a
   *  "Visiting authorities" heading is noise, but the input still needs a
   *  name. See design.md's Headings: a field label never repeats the heading
   *  above it. */
  srOnlyLabel?: boolean;
  /** Goes on the VISIBLE input, never the hidden one -- a hidden input is
   *  excluded from constraint validation entirely, so `required` there
   *  would silently do nothing. Same trick SearchableSelect already uses. */
  required?: boolean;
}) {
  const initialPerson = personValue ? people.find((p) => p.id === personValue) : undefined;
  // A person who's still assigned but fell out of the eligible list
  // (e.g. a calling change since) has no real name to show here --
  // same "Current assignment" placeholder PersonField already used --
  // but the hidden personField below still carries the real id, so an
  // untouched field keeps the real assignment on save.
  const initialText = initialPerson ? initialPerson.name : personValue ? "Current assignment" : (guestValue ?? "");

  const [text, setText] = useState(initialText);
  const [personId, setPersonId] = useState(personValue);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  // Only filter once the user has actually typed. On focus `typed` is
  // false, so the whole roster is offered -- the "drop down and scroll"
  // case that was missing entirely before.
  const query = typed ? text.trim().toLowerCase() : "";
  const matches = query ? people.filter((p) => p.name.toLowerCase().includes(query)) : people;

  function pick(person: PersonOption) {
    setPersonId(person.id);
    setText(person.name);
    setTyped(false);
    setOpen(false);
  }

  function close() {
    setOpen(false);
    setTyped(false);
    // No guest column to fall back on: anything typed that matches
    // nobody can't be saved, so snap back rather than silently lose it
    // on the next save.
    if (!guestField && !personId) setText("");
    if (!guestField && personId) {
      const current = people.find((p) => p.id === personId);
      setText(current ? current.name : "Current assignment");
    }
  }

  return (
    <label className={className ?? (inline ? "flex items-center gap-3 text-body" : "flex flex-col gap-1 text-body")}>
      {srOnlyLabel ? <span className="sr-only">{label}</span>
        : inline ? <span className="shrink-0">{label}</span>
        : label}
      <div ref={boxRef} className={inline ? "relative min-w-0 flex-1" : "relative"}>
        <input type="hidden" name={personField} value={personId} />
        {guestField && <input type="hidden" name={guestField} value={personId ? "" : text.trim()} />}
        <input
          className={inputClass}
          value={text}
          autoComplete="off"
          required={required}
          placeholder={guestField ? "Choose a person or type a name" : "Choose a person"}
          onChange={(e) => {
            setText(e.target.value);
            setPersonId("");
            setTyped(true);
            setOpen(true);
            setHighlighted(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(close, 0)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              // A bare text input submits its enclosing <form> by
              // default on Enter -- this always sits inside this
              // page's own "Save All Changes" form.
              e.preventDefault();
              if (open && matches[highlighted]) pick(matches[highlighted]);
              else close();
            } else if (e.key === "Escape") {
              close();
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
