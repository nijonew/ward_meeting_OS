"use client";

import { useEffect, useState } from "react";

const STORAGE_VERSION = "v1";

/** Scoped per signed-in account, same reasoning as usePersistedSortFilter
 *  (lib/hooks/use-persisted-sort-filter.ts) -- a shared browser used by
 *  several people shouldn't have one person's own column widths carry
 *  over to the next account that opens the same page there. */
function versionedKey(storageKey: string, userId: string | null | undefined): string {
  return `${storageKey}::user-${userId ?? "anon"}::${STORAGE_VERSION}`;
}

function loadWidths<K extends string>(
  storageKey: string,
  userId: string | null | undefined
): Partial<Record<K, number>> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(versionedKey(storageKey, userId));
    return raw ? (JSON.parse(raw) as Partial<Record<K, number>>) : null;
  } catch {
    return null;
  }
}

function saveWidths<K extends string>(
  storageKey: string,
  userId: string | null | undefined,
  widths: Record<K, number>
) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(versionedKey(storageKey, userId), JSON.stringify(widths));
  } catch {
    // Storage full or unavailable (private browsing, etc.) -- not worth surfacing to the user.
  }
}

/**
 * Persists a grid's own per-column pixel widths to localStorage, same
 * hydration-safe shape as `usePersistedSortFilter` -- that hook's own
 * doc comment has the full reasoning: React state here always starts
 * at `defaults` on both the server and the client's own first render
 * (a lazy `useState` initializer reading localStorage would mismatch
 * what the server actually sent), a mount-only effect restores the
 * saved widths right after, and a second effect persists every change
 * from then on, gated so it can never fire with the pre-restoration
 * defaults and silently overwrite a real saved width before it's even
 * been read back.
 *
 * Built first for Calling Planning's own grid (2026-11-28, the user's
 * own request: "Is there a way to make the columns in the tables have
 * adjustable widths?" -> "Try Calling Planning first") -- written as
 * shared infrastructure so a later grid doesn't need its own copy of
 * this hook, `ColumnResizeHandle`'s drag mechanics, or the
 * `<colgroup>`/`table-layout: fixed` wiring this needs on the caller's
 * own table markup.
 *
 * `defaults` is the column key -> starting width (px) map -- a column
 * missing from a stale/partial save (e.g. one added after the user's
 * last visit) falls back to its own default rather than disappearing
 * or rendering at 0.
 */
export function useResizableColumns<K extends string>(
  storageKey: string,
  defaults: Record<K, number>,
  userId?: string | null
) {
  const [widths, setWidths] = useState<Record<K, number>>(defaults);
  const [hasHydrated, setHasHydrated] = useState(false);

  useEffect(() => {
    // Reading an external system (localStorage) on mount and syncing it
    // into React state is exactly the legitimate useEffect case React's
    // own docs describe -- not the "derive state from a render"
    // anti-pattern react-hooks/set-state-in-effect otherwise warns about.
    /* eslint-disable react-hooks/set-state-in-effect */
    const saved = loadWidths<K>(storageKey, userId);
    setWidths({ ...defaults, ...saved });
    setHasHydrated(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `defaults` is a stable module-level constant at every real call site, not re-created per render
  }, [storageKey, userId]);

  useEffect(() => {
    if (!hasHydrated) return;
    saveWidths(storageKey, userId, widths);
  }, [storageKey, userId, widths, hasHydrated]);

  /** Widens or narrows one column by `deltaPx` (negative to shrink),
   *  clamped so it can never go below `minWidth`. */
  const resizeColumn = (key: K, deltaPx: number, minWidth: number) => {
    setWidths((prev) => ({ ...prev, [key]: Math.max(minWidth, (prev[key] ?? defaults[key]) + deltaPx) }));
  };

  /** Back to this column's own starting width -- the resize handle's
   *  double-click action. */
  const resetColumn = (key: K) => {
    setWidths((prev) => ({ ...prev, [key]: defaults[key] }));
  };

  return { widths, resizeColumn, resetColumn };
}
