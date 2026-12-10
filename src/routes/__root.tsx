import { useMutation, useQuery, useSuspenseQuery, type QueryClient } from "@tanstack/react-query";
import { HeadContent, Link, Outlet, Scripts, useRouter, createRootRouteWithContext } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { FeedbackWidget } from "../features/feedback/feedback-widget";
import { HeaderActionsProvider } from "@/src/components/HeaderActions";
import { NavDrawer } from "../components/NavDrawer";
import type { NavSection } from "../features/meetings/home-nav-sections";
import styles from "../styles.css?url";
import { siteDetailsQuery } from "../site.queries";
import { signOut } from "../features/auth/session.functions";

import { sessionQuery } from "../features/auth/session.queries";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: async ({ context }) => {
    const [{ wardName, season }] = await Promise.all([
      context.queryClient.ensureQueryData(siteDetailsQuery),
      context.queryClient.fetchQuery(sessionQuery),
    ]);
    return { wardName, season };
  },
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: ({ loaderData }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "description", content: "Ward meeting agendas, assignments, and sacrament program planning." },
      { title: loaderData?.wardName ?? "Ward OS" },
    ],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "icon", type: "image/png", sizes: "32x32", href: `/icons/icon-${loaderData?.season ?? "default"}.png` },
      { rel: "apple-touch-icon", sizes: "180x180", href: `/icons/apple-touch-icon-${loaderData?.season ?? "default"}.png` },
    ],
  }),
  shellComponent: Document,
  component: SiteLayout,
  notFoundComponent: () => <p>Page not found.</p>,
});

function Document({ children }: { children: ReactNode }) {
  const { data: details } = useQuery(siteDetailsQuery);
  return (
    <html lang="en" data-season={details?.season}>
      <head><HeadContent /></head>
      <body>{children}<Scripts /></body>
    </html>
  );
}

function SiteLayout() {
  const { data: { wardName } } = useSuspenseQuery(siteDetailsQuery);
  const { data: { signedIn, whoAmI, featureList } } = useSuspenseQuery(sessionQuery);
  const router = useRouter();
  const logout = useMutation({
    mutationFn: () => signOut(),
    onSuccess: async () => {
      router.options.context.queryClient.clear();
      await router.navigate({ to: "/", replace: true, reloadDocument: true });
    },
  });

  const thisWeekSection: NavSection = {
    title: "This week",
    links: [
      { title: "Announcements", to: "/announcements/public" },
      { title: "Calendar", to: "/calendar" },
      ...(signedIn
        ? [
            { title: "Youth Activities", to: "/youth-activities", search: { readonly: 1 } },
            { title: "YM/YW Lessons", to: "/ym-yw-lessons" },
            { title: "Elders Quorum / Relief Society Lessons", to: "/adult-teaching-lessons" },
          ]
        : []),
    ],
  };

  return (
    <HeaderActionsProvider>
      {(headerActionSlot) => (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col px-6 py-12 sm:px-8">
      <header className="sticky top-0 z-20 flex flex-col gap-2 border-b-2 border-accent bg-paper pb-6 sm:flex-row sm:items-baseline sm:justify-between">
        <div className="flex items-center gap-3">
          <NavDrawer thisWeekSection={thisWeekSection} />
          {/* Deliberately off the content type scale. The wordmark is chrome,
              not a heading -- it happens to sit at display-m's size, but it
              shouldn't follow display-m if section headings are ever retuned.
              design.md's scale has no wordmark step; leave this as a raw size
              rather than borrowing a content token for it. */}
          <Link to="/" className="font-display text-xl tracking-tight text-accent transition-colors hover:text-accent-deep">
            {wardName}
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          {/* A page's save button is painted in here, so it stays on screen
              however far down a long grid you've scrolled. First in the
              cluster, so it reads as the primary action rather than trailing
              behind "Sign out". */}
          {headerActionSlot}
          {whoAmI && (
            <span className="text-caption text-ink-muted" title={`Features: ${featureList}`}>
              {whoAmI}
            </span>
          )}
          {signedIn ? (
            <button
              type="button"
              onClick={() => logout.mutate()}
              disabled={logout.isPending}
              className="font-body text-mono-label uppercase text-ink-muted transition-colors hover:text-ink"
            >
              {logout.isPending ? "Signing out…" : "Sign out"}
            </button>
          ) : (
            /* Primary button per design.md's Components > Buttons: accent
               background, 4px radius, no shadow, hover accent-deep. Signing in
               is the one action a logged-out visitor has -- it read as a muted
               uppercase label before, indistinguishable from the "Sign out"
               text it shares a slot with. Sign out stays quiet on purpose:
               design.md reserves accent for the primary action, not every
               control in the header. */
            <Link
              to="/login"
              search={{ error: undefined }}
              preload={false}
              className="rounded bg-accent px-3 py-2 font-body text-caption text-paper transition-colors hover:bg-accent-deep"
            >
              Sign in
            </Link>
          )}
        </div>
      </header>
      {logout.isError && <p role="alert" className="mt-4 text-body text-danger">Could not sign out. Try again.</p>}
      <Outlet />
      {signedIn && <FeedbackWidget />}
    </main>
      )}
    </HeaderActionsProvider>
  );
}
