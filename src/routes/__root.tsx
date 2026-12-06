import { useMutation, useQuery, useSuspenseQuery, type QueryClient } from "@tanstack/react-query";
import { HeadContent, Link, Outlet, Scripts, useRouter, createRootRouteWithContext } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { FeedbackWidget } from "../features/feedback/feedback-widget";
import styles from "../styles.css?url";
import { siteDetailsQuery } from "../site.queries";
import { signOut } from "../features/auth/session.functions";

import { sessionQuery } from "../features/auth/session.queries";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: async ({ context }) => {
    const [{ wardName }] = await Promise.all([
      context.queryClient.ensureQueryData(siteDetailsQuery),
      context.queryClient.fetchQuery(sessionQuery),
    ]);
    return { wardName };
  },
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: ({ loaderData }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: loaderData?.wardName ?? "Ward OS" },
    ],
    links: [{ rel: "stylesheet", href: styles }],
  }),
  shellComponent: Document,
  component: SiteLayout,
  notFoundComponent: () => <p>Page not found.</p>,
  errorComponent: PageLoadError,
});

function PageLoadError() {
  const router = useRouter();
  return (
    <div role="alert">
      <p>Ward OS could not load this page.</p>
      <button type="button" onClick={() => void router.invalidate()}>Try again</button>
    </div>
  );
}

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
  const { data: { signedIn } } = useSuspenseQuery(sessionQuery);
  const router = useRouter();
  const logout = useMutation({
    mutationFn: () => signOut(),
    onSuccess: async () => {
      router.options.context.queryClient.clear();
      await router.navigate({ to: "/", replace: true, reloadDocument: true });
    },
  });

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-6 py-12 sm:px-8">
      <header className="flex items-center justify-between border-b border-rule pb-3">
        <Link to="/" className="font-display text-xl font-bold">{wardName}</Link>
        {signedIn ? (
          <button type="button" onClick={() => logout.mutate()} disabled={logout.isPending}>Sign out</button>
        ) : (
          <Link to="/login" search={{ error: undefined }} preload={false}>Sign in</Link>
        )}
      </header>
      {logout.isError && <p role="alert">Could not sign out. Try again.</p>}
      <Outlet />
      {signedIn && <FeedbackWidget />}
    </main>
  );
}
