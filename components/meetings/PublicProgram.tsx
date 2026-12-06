import type { PublicSacramentView } from "@/lib/data/public-program-data";

export function PublicProgram({ view }: { view: PublicSacramentView }) {
  return (
    <div className="flex flex-col gap-1">
      {view.items.map((item, i) => (
        <div
          key={i}
          // flex-wrap (2026-10-31, mobile-friendliness pass) -- a long
          // heading (a musical number's title) next to a long detail
          // (several performer names) had no way to drop onto its own
          // line on a narrow phone screen, same fix already applied to
          // the public Announcements page's identical heading+detail
          // row (app/announcements/public/page.tsx).
          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-rule/40 py-2 last:border-0"
        >
          <span className="text-ink">{item.heading}</span>
          {item.detail && (
            <span className="text-right text-ink-muted">
              {item.url ? (
                // Opens in a new tab (2026-11-05, the user's own
                // request) -- rel="noopener noreferrer" alongside
                // target="_blank" so the new tab can't reach back into
                // this page via window.opener.
                <a href={item.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-ink">
                  {item.detail}
                </a>
              ) : (
                item.detail
              )}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
