import type { ConductingRow } from "@/lib/data/conducting-rows";

/**
 * Read-only presentation for the Conducting view's rows.
 *
 * **Reworked 2026-11-05** (the user pasted the raw text of a real
 * script: "The actual script text is the smallest text, the section
 * title and the data to be presented are larger and stand out more
 * than the actual script and provide a lot of data that is in the
 * script and is unnecessarily repeated"). Wherever a row had both a
 * `value` and a `wording`, `wording` was always built by interpolating
 * that exact `value` into a sentence, so showing both said the same
 * thing twice. A row renders `wording` when it has one, falling back
 * to `value`, and whichever shows is the full-size line.
 *
 * **Labels stopped rendering entirely, 2026-12-10**, after the user
 * annotated a full week's script line by line: nearly every one of
 * them was marked "this can be deleted". They were right -- in a
 * script read aloud at the pulpit, "Opening Hymn" above the sentence
 * that says "we will begin our meeting by singing hymn number 1211" is
 * noise between the conductor and the words they are there to say.
 *
 * `label` is still on the row model (it is the element's own name, and
 * useful for identifying a row), it is simply not shown. The handful of
 * rows that genuinely need a visible title carry `heading` instead --
 * today only the pulled announcements, where the user explicitly asked
 * for the title to stay ("the whole section that follows shows the
 * announcements for the week and they can stay as is"). That
 * distinction is the whole reason `heading` exists rather than this
 * component simply keeping `label` for some rows: a row that needs a
 * heading has to say so, instead of the renderer guessing from the
 * element key.
 *
 * **Section headings became plain rules, same day.** The four section
 * rows (Opening, Administration of the Sacrament, Teaching Program,
 * Closing) were each marked for deletion, but the user also marked
 * three specific places where they wanted the horizontal rule kept --
 * so `divider` replaces `section`: the same rule, no text. Where the
 * rules go is decided in `buildConductingRows`/`conducting-read.ts`,
 * not here.
 *
 * **Hymn rows became links, 2026-11-28.** Conducting has no separate
 * heading/detail split to hang a narrower link on -- a hymn row is one
 * flowing sentence -- so the whole line becomes the link rather than
 * trying to isolate the title substring out of a generated sentence.
 * Always opens in a new tab, same as the public program.
 */
export function ConductingRowList({ rows }: { rows: ConductingRow[] }) {
  return (
    <div className="flex flex-col gap-4">
      {rows.map((row) => {
        if (row.kind === "divider") {
          return <hr key={row.id} className="mt-2 border-t-2 border-rule" />;
        }

        const text = row.wording || row.value;

        // Nothing to say and nothing to title it with. Rows reach this
        // state legitimately -- a suppressed sacrament-transition
        // sentence, an element whose value was never filled in -- and a
        // blank gap in a script is worse than no row at all.
        if (!text && !row.heading) return null;

        return (
          <div key={row.id}>
            {row.heading && (
              <p className="font-display text-display-s text-ink">{row.heading}</p>
            )}
            {text &&
              (row.url ? (
                <a
                  href={row.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-body leading-relaxed text-ink underline hover:text-accent"
                >
                  {text}
                </a>
              ) : (
                <p className="text-body leading-relaxed text-ink">{text}</p>
              ))}
          </div>
        );
      })}
    </div>
  );
}
