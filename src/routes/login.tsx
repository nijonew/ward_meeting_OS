import { useMutation } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { getSessionStatus, signIn } from "../features/auth/session.functions";

export const Route = createFileRoute("/login")({
  beforeLoad: async () => {
    const { signedIn } = await getSessionStatus();
    if (signedIn) throw redirect({ to: "/" });
  },
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "Sign in" }] }),
  component: Login,
});

function Login() {
  const router = useRouter();
  const login = useMutation({
    mutationFn: (form: FormData) => signIn({ data: form }),
    onSuccess: async (result) => {
      if (result.success) {
        router.options.context.queryClient.clear();
        await router.invalidate();
        await router.navigate({ to: "/" });
      }
    },
  });
  const error = login.data?.error ?? (login.isError ? "Could not sign in. Try again." : undefined);

  return (
    <section className="mx-auto w-full max-w-sm">
      <h1 className="font-display text-3xl">Sign in</h1>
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
    </section>
  );
}
