import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { parseBulkMusicText, type ParsedMusicRow } from "@/lib/data/music-parsing";
import { MUSIC_TYPES } from "@/lib/data/sacrament-constants";
import type { PersonOption } from "@/lib/data/people";


function typeLabel(value: string | null) {
  if (!value) return "–";
  return MUSIC_TYPES.find((t) => t.value === value)?.label ?? value;
}

export function BulkMusicEntry({ people, submit }: {
  people: PersonOption[];
  submit: (text: string, rows: ParsedMusicRow[]) => Promise<{ error?: string; count?: number }>;
}) {
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<ParsedMusicRow[] | null>(null);
  const upload = useMutation({
    mutationFn: () => submit(text, parsed ?? []),
    onSuccess: (result) => {
      if (result.error) return;
      setText("");
      setParsed(null);
    },
  });
  const { isPending: pending, data: result } = upload;

  const validCount = useMemo(
    () => (parsed ?? []).filter((r) => r.errors.length === 0).length,
    [parsed]
  );

  function handlePreview() {
    upload.reset();
    setParsed(parseBulkMusicText(text, people));
  }

  return (
    <div className="rounded border border-rule bg-surface p-6">
      <h2 className="font-display text-display-m">Bulk Add Music</h2>
      <p className="mt-1 text-caption text-ink-muted">
        Paste rows copied from a spreadsheet: Date, Type, Hymn Number, Piece Name, Performer,
        Group Name, Accompanist. Hymn Number can be left blank with just a Piece Name, or just a
        number to auto-fill the title from Music Reference -- prefix it with &ldquo;C&rdquo;
        (e.g. C20) for a Children&rsquo;s Songbook number, since those overlap the 1985 Hymnal&rsquo;s
        own numbering. A header row is fine if included. Meetings that don&rsquo;t exist yet are
        created automatically.
      </p>

      <textarea
        value={text}
        disabled={pending}
        onChange={(e) => {
          setText(e.target.value);
          setParsed(null);
          upload.reset();
        }}
        rows={8}
        placeholder={"8/9/2026\tOpening Hymn\t19\tCome, Come, Ye Saints\n8/9/2026\tMusical Number\t\tHow Great Thou Art\tJane Doe"}
        className="mt-3 block w-full rounded border border-rule bg-paper px-3 py-2 font-mono text-caption text-ink"
      />

      <button
        type="button"
        onClick={handlePreview}
        disabled={pending || !text.trim()}
        className="mt-3 rounded border border-rule px-4 py-2 text-body font-medium text-ink transition-colors hover:bg-ink/5 disabled:opacity-50"
      >
        Preview
      </button>

      {parsed && (
        <div className="mt-4">
          <p className="text-caption text-ink-muted">
            {validCount} of {parsed.length} row{parsed.length === 1 ? "" : "s"} ready to submit.
          </p>

          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-caption">
              <thead>
                <tr className="border-b border-rule text-ink-muted">
                  <th className="py-1.5 pr-3 font-mono uppercase tracking-wider">Date</th>
                  <th className="py-1.5 pr-3 font-mono uppercase tracking-wider">Type</th>
                  <th className="py-1.5 pr-3 font-mono uppercase tracking-wider">Piece</th>
                  <th className="py-1.5 pr-3 font-mono uppercase tracking-wider">Performer</th>
                  <th className="py-1.5 pr-3 font-mono uppercase tracking-wider">Accompanist</th>
                  <th className="py-1.5 font-mono uppercase tracking-wider">Status</th>
                </tr>
              </thead>
              <tbody>
                {parsed.map((row, i) => (
                  <tr key={i} className="border-b border-rule/40">
                    <td className="py-1.5 pr-3">{row.dateIso ?? (row.dateText || "–")}</td>
                    <td className="py-1.5 pr-3">{typeLabel(row.type) || row.typeText}</td>
                    <td className="py-1.5 pr-3">
                      {row.pieceName ?? "–"}
                      {row.hymnNumber ? ` (Hymn ${row.hymnNumber})` : ""}
                    </td>
                    <td className="py-1.5 pr-3">
                      {row.matchedIndividualName ? (
                        row.matchedIndividualName
                      ) : row.performerText ? (
                        <span className="text-accent">{row.performerText} (unmatched)</span>
                      ) : (
                        "–"
                      )}
                    </td>
                    <td className="py-1.5 pr-3">
                      {row.matchedAccompanistName ??
                        (row.accompanistText ? (
                          <span className="text-accent">{row.accompanistText} (unmatched)</span>
                        ) : (
                          "–"
                        ))}
                    </td>
                    <td className="py-1.5">
                      {row.errors.length > 0 ? (
                        <span className="text-danger">{row.errors.join("; ")}</span>
                      ) : (
                        <span className="text-success">OK</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            type="button"
            onClick={() => upload.mutate()}
            disabled={validCount === 0 || pending}
            className="mt-4 rounded bg-accent px-4 py-2 text-body font-medium text-paper transition-colors hover:bg-accent-deep disabled:opacity-50"
          >
            {pending ? "Submitting..." : `Submit ${validCount} row${validCount === 1 ? "" : "s"}`}
          </button>
        </div>
      )}

      {(upload.isError || result?.error) && <p role="alert" className="mt-3 text-body text-danger">{result?.error ?? "Could not submit music."}</p>}
      {result?.count !== undefined && (
        <p className="mt-3 text-body text-ink">
          Submitted {result.count} item{result.count === 1 ? "" : "s"}.
        </p>
      )}
    </div>
  );
}
