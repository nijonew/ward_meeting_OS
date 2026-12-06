import type { ReactNode } from "react";
import { formatAnnouncementScheduleLine, groupAndSortAnnouncements } from "@/lib/data/announcement-schedule";
import type { PublicAnnouncement } from "@/lib/data/public-announcement";

/** Body + Link button -- everything about one announcement except its
 *  title and schedule, whose placement differs between a lone
 *  announcement (title + schedule share one row) and a grouped
 *  sub-item (no title of its own; the schedule effectively stands in
 *  for it). Both call sites render those two separately, then this.
 *
 *  **No Organization line, 2026-10-25** (the user's own request: "I
 *  want to not include the 'submitting organization'... portion of
 *  announcements in the announcements page at this time") -- still
 *  collected on the submit form and shown in Manage Announcements/
 *  Table Admin, just not on this public page. */
function AnnouncementBody({ a }: { a: PublicAnnouncement }) {
  return (
    <>
      {a.body && <p className="mt-2 whitespace-pre-wrap text-ink-muted">{a.body}</p>}
      {/* 2026-11-01, migration 099 -- an optional flyer/photo attached
          at submission time. Plain <img>, not next/image: this app has
          never used next/image anywhere, and a config-less <Image>
          component would need the Storage CDN's own host allow-listed
          in next.config -- not worth it for one image per announcement. */}
      {a.image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={a.image_url}
          alt=""
          className="mt-2 max-h-80 w-auto max-w-full rounded border border-rule object-contain"
        />
      )}
      {/* 2026-10-13, the user's own request: "can we get the word
          'Link' to show up in the public views of the announcements as
          a hyperlink to any announcement that has a url?" -- the title
          itself has been clickable since 2026-10-10, but nothing
          visibly said so; this is a plainer, more obvious second way
          to reach the same URL. */}
      {a.link_url && (
        <a
          href={a.link_url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex items-center gap-1 rounded border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent hover:bg-accent/20"
        >
          Link <span aria-hidden="true">&rarr;</span>
        </a>
      )}
    </>
  );
}

function LinkedText({ href, children }: { href: string | null; children: ReactNode }) {
  if (!href) return <>{children}</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline decoration-ink-muted/40 hover:decoration-ink">
      {children}
    </a>
  );
}

export function AnnouncementList({ announcements }: { announcements: PublicAnnouncement[] }) {
  const groups = groupAndSortAnnouncements(announcements);

  return (
  <div className="rounded border border-rule bg-surface p-6">
    {groups.length === 0 ? (
      <p className="text-sm text-ink-muted">Nothing posted yet.</p>
    ) : (
      <ul className="flex flex-col gap-4">
        {groups.map((group) => {
          // A lone announcement keeps its exact original layout --
          // title and schedule share one row, same as before this
          // change. Only a real cluster (>1 same-titled item) gets
          // the new shared-heading treatment.
          if (group.items.length === 1) {
            const a = group.items[0];
            const schedule = formatAnnouncementScheduleLine(a);
            return (
              <li key={a.id} className="rounded border border-rule/60 px-3 py-2 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-display text-base text-ink">
                    <LinkedText href={a.link_url}>{a.title}</LinkedText>
                  </span>
                  {schedule && (
                    <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted/70">
                      {schedule}
                    </span>
                  )}
                </div>
                <AnnouncementBody a={a} />
              </li>
            );
          }

          return (
            <li key={group.items.map((a) => a.id).join("-")} className="rounded border border-rule/60 px-3 py-2 text-sm">
              <span className="font-display text-base text-ink">
                <LinkedText href={group.items[0].link_url}>{group.title}</LinkedText>
              </span>
              <ul className="mt-2 flex flex-col gap-3 divide-y divide-rule/40">
                {group.items.map((a) => {
                  const schedule = formatAnnouncementScheduleLine(a);
                  return (
                    <li key={a.id} className="pt-3 first:pt-0">
                      {schedule && (
                        <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted/70">{schedule}</p>
                      )}
                      <AnnouncementBody a={a} />
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
    )}
  </div>
  );
}
