import type { ReactNode } from "react";
import type { CalendarItem, CalendarItemKind } from "@/lib/data/calendar-data";
import type { calendarMonth } from "@/lib/data/calendar-month";

const KIND_LABELS: Record<CalendarItemKind, string> = {
  // "Sacrament Meeting Cancelled," not the bare type name, 2026-11-04 --
  // this kind only ever shows up when one's cancelled now (see
  // getCancelledSacramentMeetings, lib/data/calendar.ts), so the plain
  // "Sacrament Meeting" label would wrongly suggest this dot shows up
  // every Sunday.
  sacrament: "Sacrament Meeting Cancelled",
  ward: "Ward Event",
  announcement: "Announcement",
  youth: "Youth Activity",
  meeting: "My Meetings",
};

const KIND_DOT_CLASS: Record<CalendarItemKind, string> = {
  sacrament: "bg-accent",
  ward: "bg-ink/40",
  announcement: "bg-danger",
  youth: "bg-success",
  meeting: "bg-ink",
};

function DayItem({ item, itemLink }: { item: CalendarItem; itemLink: CalendarProps["itemLink"] }) {
  const content = (
    <span className="flex items-start gap-1">
      <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${KIND_DOT_CLASS[item.kind]}`} aria-hidden="true" />
      <span className="text-ink">{item.title}</span>
    </span>
  );
  if (!item.meetingLink) return content;
  return itemLink(item.meetingLink, content);
}

interface CalendarProps {
  calendar: ReturnType<typeof calendarMonth>;
  items: CalendarItem[];
  isVerified: boolean;
  monthLink: (target: { y?: number; m?: number }, label: ReactNode, className: string) => ReactNode;
  itemLink: (meeting: NonNullable<CalendarItem["meetingLink"]>, label: ReactNode) => ReactNode;
}

export function Calendar({ calendar, items, isVerified, monthLink, itemLink }: CalendarProps) {
  const { days, prevYear, prevMonth, nextYear, nextMonth, isCurrentMonth, monthLabel } = calendar;
  const itemsByDate = new Map<string, CalendarItem[]>();
  for (const item of items) {
    const list = itemsByDate.get(item.date);
    if (list) list.push(item);
    else itemsByDate.set(item.date, [item]);
  }

  return (
    <>
      <section className="mt-4">
        <h1 className="rise-in font-display text-3xl leading-tight sm:text-4xl">Calendar</h1>
      </section>

      <div className="flex items-center justify-between">
        {monthLink({ y: prevYear, m: prevMonth }, "← Previous", "text-sm text-ink-muted hover:text-ink")}
        <div className="flex items-center gap-3">
          <p className="font-display text-lg">{monthLabel}</p>
          {!isCurrentMonth && (
            monthLink({}, "Today", "text-xs font-mono uppercase tracking-wider text-accent hover:underline")
          )}
        </div>
        {monthLink({ y: nextYear, m: nextMonth }, "Next →", "text-sm text-ink-muted hover:text-ink")}
      </div>

      <div className="overflow-x-auto rounded border border-rule bg-surface">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-7 border-b border-rule">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label) => (
              <div
                key={label}
                className="px-2 py-1 text-center font-mono text-[10px] uppercase tracking-wider text-ink-muted"
              >
                {label}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const dayItems = itemsByDate.get(d.iso) ?? [];
              return (
                <div
                  key={d.iso}
                  className={[
                    "min-h-[6rem] border-b border-r border-rule/60 p-1.5",
                    d.inMonth ? "bg-surface" : "bg-paper/40",
                  ].join(" ")}
                >
                  <p
                    className={[
                      "font-mono text-[11px]",
                      d.isToday
                        ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-accent text-paper"
                        : d.inMonth
                          ? "text-ink"
                          : "text-ink-muted/50",
                    ].join(" ")}
                  >
                    {d.day}
                  </p>
                  <ul className="mt-1 flex flex-col gap-0.5">
                    {dayItems.map((item, i) => (
                      <li key={i} className="text-[11px] leading-tight">
                        <DayItem item={item} itemLink={itemLink} />
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-4 text-xs text-ink-muted">
        {(Object.keys(KIND_LABELS) as CalendarItemKind[])
          .filter((kind) => (kind !== "youth" && kind !== "meeting") || isVerified)
          .map((kind) => (
            <span key={kind} className="flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${KIND_DOT_CLASS[kind]}`} aria-hidden="true" />
              {KIND_LABELS[kind]}
            </span>
          ))}
      </div>
    </>
  );
}
