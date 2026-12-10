import { Link } from "@tanstack/react-router";
import type { MeetingTypeSlug } from "@/lib/types";

const SACRAMENT_TABS = [
  { to: "/meetings/$id/planning" as const, label: "Planning" },
  { to: "/meetings/$id/conducting" as const, label: "Conducting" },
  { to: "/meetings/$id/public" as const, label: "Public" },
];

const COLLABORATIVE_TABS = [
  { to: "/meetings/$id/planning" as const, label: "Planning" },
  { to: "/meetings/$id/archived" as const, label: "Public" },
];

const activeClass = "border-ink text-ink";
const inactiveClass = "border-transparent text-ink-muted hover:border-rule hover:text-ink";

/**
 * Planning/Conducting/Public as real tabs, so anyone who can reach more
 * than just the public program can move between views in one click --
 * 2026-12-09, the user's own request ("there is now no way to get back
 * to the other views from the public view... like tabs in the
 * meeting"). Plain router Links with router-driven active styling, no
 * extra data fetch of its own -- reuses whatever `meetings.$id.tsx`
 * already fetched for the week-nav arrows.
 */
export function MeetingTabNav({ id, meetingType }: { id: string; meetingType: MeetingTypeSlug }) {
  const tabs = meetingType === "sacrament-meeting" ? SACRAMENT_TABS : COLLABORATIVE_TABS;

  return (
    <nav className="mt-4 flex gap-4 border-b border-rule text-body" aria-label="Meeting views">
      {tabs.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          params={{ id }}
          className={`border-b-2 pb-2 ${inactiveClass}`}
          activeOptions={{ exact: true }}
          activeProps={{ className: `border-b-2 pb-2 ${activeClass}` }}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
