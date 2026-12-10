import { useMutation } from "@tanstack/react-query";
import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { loginDestination } from "../features/auth/login-destination";
import { signIn } from "../features/auth/session.functions";

import { sessionQuery } from "../features/auth/session.queries";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { error?: "invalid_link"; next?: string } => ({
    error: search.error === "invalid_link" ? "invalid_link" as const : undefined,
    next: loginDestination(search.next),
  }),
  beforeLoad: async ({ search, context }) => {
    if (search.error) return;
    const { signedIn } = await context.queryClient.fetchQuery(sessionQuery);
    if (signedIn) throw redirect({ href: search.next ?? "/" });
  },
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "Sign in" }] }),
  component: Login,
});

function Login() {
  const router = useRouter();
  const search = Route.useSearch();
  const login = useMutation({
    mutationFn: (form: FormData) => signIn({ data: form }),
    onSuccess: async (result) => {
      if (result.success) {
        router.options.context.queryClient.clear();
        await router.navigate({ href: search.next ?? "/", replace: true, reloadDocument: true });
      }
    },
  });
  const error = login.data?.error ?? (login.isError ? "Could not sign in. Try again." : undefined);

  return (
    <section className="mx-auto w-full max-w-sm">
      <h1 className="font-display text-display-l">Sign in</h1>
      {search.error && <p role="alert" className="mt-4 text-danger">This link is invalid or expired. Request a new one below.</p>}
      <form action={(form) => login.mutate(form)} className="mt-6 flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          Email
          <input className="rounded border border-rule bg-surface px-3 py-2" type="email" name="email" autoComplete="username" required />
        </label>
        <label className="flex flex-col gap-1">
          Password
          <input className="rounded border border-rule bg-surface px-3 py-2" type="password" name="password" autoComplete="current-password" required />
        </label>
        <button className="rounded bg-accent px-3 py-2 font-semibold text-paper" disabled={login.isPending}>
          {login.isPending ? "Signing in…" : "Sign in"}
        </button>
        {error && <p role="alert" className="text-danger">{error}</p>}
      </form>
      <div className="mt-4 flex flex-col gap-2 text-body underline">
        <Link to="/auth/reset-password">Forgot your password?</Link>
        <Link to="/auth/request-access">Request access</Link>
      </div>
    </section>
  );
}
