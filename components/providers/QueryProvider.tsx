"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

/**
 * The app-wide TanStack Query cache (2026-12-02).
 *
 * **Why this exists.** Every one of this app's ~59 routes is dynamic
 * (every page reads cookies via `getSessionUser`), so before this,
 * *every* navigation and *every* save paid a full server render:
 * `getSessionUser`'s own 3 sequential Supabase round trips, plus
 * whatever that page fetches (up to 12 on `/meetings/[id]/planning`),
 * plus -- on any page that calls `getUpcomingMeetings` -- the entire
 * meeting generate/cancel/auto-archive sweep. Navigating back to a
 * page you'd just left re-ran all of it from scratch, because there
 * was no client-side cache anywhere in the app.
 *
 * A Query cache changes the shape of that: the server render still
 * happens on first visit (and still provides the initial data, so
 * first paint is no slower), but a *return* visit renders from cache
 * immediately and revalidates in the background, and a save updates
 * the cache directly instead of going through `revalidatePath` -> full
 * server re-render -> re-render every row.
 *
 * **Why `useState` and not a module-level client.** A `QueryClient`
 * created at module scope would be shared across every request on the
 * server, leaking one user's cached data into another's render. Created
 * in `useState` it's per-component-instance, which on the client means
 * one per browser tab and on the server means one per request.
 */
export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Long enough that moving between pages in a normal
            // editing session is a cache hit, short enough that a
            // change someone else made shows up quickly. A refetch
            // still happens in the background past this -- stale data
            // is shown instantly, never withheld while revalidating.
            staleTime: 30_000,
            // Kept in memory well past staleTime so navigating away
            // and back is instant even once the data is stale.
            gcTime: 5 * 60_000,
            // This app is a shared admin tool -- several people can be
            // editing the same meeting or roster at once, so picking
            // the tab back up should re-check rather than trust a
            // minutes-old cache.
            refetchOnWindowFocus: true,
            retry: 1,
          },
          mutations: { retry: 0 },
        },
      })
  );

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
