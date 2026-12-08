import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";

interface TileProps {
  title: string;
  to?: string;
  search?: Record<string, unknown>;
  params?: Record<string, unknown>;
  comingSoon?: boolean;
  /** Overrides the disabled-state caption, normally "Coming soon" --
   *  for a tile that's disabled for a *reason* someone can act on
   *  (e.g. "Please log in to see youth activities") rather than "not
   *  built yet." Only shown while the tile is disabled. */
  disabledLabel?: string;
}

/**
 * One tile in a tile grid (landing page, hub pages). If `to` is
 * omitted (or `comingSoon` is set), the tile renders as a disabled/
 * grayed card instead of a link -- same visual language the dashboard
 * uses for not-yet-built meeting types.
 *
 * Port of the pre-migration `components/Tile.tsx`, restoring the exact
 * visual spec design.md calls for after the TanStack Start migration's
 * rewrite dropped it in favor of ad hoc per-page classes.
 */
export function Tile({ title, to, search, params, comingSoon, disabledLabel }: TileProps) {
  const isDisabled = comingSoon || !to;

  const card = (
    <div
      className={[
        "flex h-full flex-col rounded border px-5 py-4 transition-colors",
        isDisabled ? "border-rule/60" : "border-rule bg-surface hover:border-rule-strong",
      ].join(" ")}
    >
      <span className={["font-display text-lg", isDisabled ? "text-ink/40" : "text-ink"].join(" ")}>
        {title}
      </span>
      {isDisabled && (
        <span className="mt-2 font-mono text-[10px] uppercase tracking-wider text-ink-muted/70">
          {disabledLabel ?? "Coming soon"}
        </span>
      )}
    </div>
  );

  if (isDisabled) {
    return <li>{card}</li>;
  }

  return (
    <li>
      <Link to={to} search={search} params={params} className="block h-full">
        {card}
      </Link>
    </li>
  );
}

export function TileGrid({ children }: { children: ReactNode }) {
  return <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</ul>;
}

/** Section heading style shared by every tile grid section (home page,
 *  nav drawer) -- mono, uppercase, tracked. Matches the pre-migration
 *  "This week"/getNavSections() section-label treatment exactly. */
export const sectionLabelClass = "font-mono text-xs uppercase tracking-wider text-ink-muted";
