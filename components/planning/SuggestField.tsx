import { useRef, useState } from "react";

const inputClass = "w-full rounded border border-rule bg-surface px-2 py-2";
const MAX_SUGGESTIONS = 20;

/**
 * A text field that suggests from a fixed list but accepts anything
 * typed -- one field name, one plain string value.
 *
 * Distinct from `PersonOrGuestField`, which looks the same but resolves
 * to a real person id and so has to submit two fields (person id OR
 * guest name). This one backs a column that is just text, so there is
 * nothing to resolve: a picked suggestion and a typed name are stored
 * identically.
 *
 * Built 2026-12-09 for Stake Business's announcer, where the
 * suggestions are whoever is already listed under Visiting Authorities
 * on the same meeting (the user's own request: "selected via dropdown
 * of the visiting authorities listed in the earlier visiting authority
 * field or by write-in").
 */
export function SuggestField({
  label, name, value, options, className, placeholder,
}: {
  label: string;
  name: string;
  value: string;
  options: string[];
  /** Applied to the wrapping label, so a caller can size it in a row. */
  className?: string;
  placeholder?: string;
}) {
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const query = text.trim().toLowerCase();
  // With the field empty, show the whole list -- that is the "dropdown
  // of the visiting authorities" case, where there is nothing typed yet
  // to filter by and the point is to see who is available.
  const matches = (query
    ? options.filter((o) => o.toLowerCase().includes(query))
    : options
  ).slice(0, MAX_SUGGESTIONS);

  return (
    <label className={className ?? "flex flex-col gap-1 text-body"}>
      {label}
      <div ref={boxRef} className="relative">
        <input
          className={inputClass}
          name={name}
          value={text}
          placeholder={placeholder}
          autoComplete="off"
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setHighlighted(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 0)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              // A bare text input submits its enclosing <form> on Enter
              // by default, and this always sits inside the page's own
              // "Save All Changes" form.
              e.preventDefault();
              if (open && matches[highlighted]) {
                setText(matches[highlighted]);
                setOpen(false);
              } else {
                setOpen(false);
              }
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
            {matches.map((option, i) => (
              <button
                key={option}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setText(option);
                  setOpen(false);
                }}
                onMouseEnter={() => setHighlighted(i)}
                className={`block w-full truncate px-2 py-1 text-left ${i === highlighted ? "bg-accent-soft" : "hover:bg-accent-soft"}`}
              >
                {option}
              </button>
            ))}
          </div>
        )}
      </div>
    </label>
  );
}
