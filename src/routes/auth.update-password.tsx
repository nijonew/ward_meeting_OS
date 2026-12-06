import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { AccountField, AccountForm } from "../features/auth/account-form";
import { updatePassword } from "../features/auth/account.functions";

import { sessionQuery } from "../features/auth/session.queries";

export const Route = createFileRoute("/auth/update-password")({
  beforeLoad: async ({ context }) => {
    const { signedIn } = await context.queryClient.fetchQuery(sessionQuery);
    if (!signedIn) throw redirect({ to: "/login", search: { error: "invalid_link" } });
  },
  head: () => ({ meta: [{ title: "Set a new password" }] }),
  component: UpdatePassword,
});

function UpdatePassword() {
  const router = useRouter();
  return (
    <AccountForm title="Set a new password" submitLabel="Save password" success="Password updated."
      submit={async (form) => {
        const result = await updatePassword({ data: form });
        if (result.success) await router.navigate({ to: "/" });
        return result;
      }}>
      <AccountField label="New password" name="password" type="password" autoComplete="new-password" />
      <AccountField label="Confirm password" name="confirm" type="password" autoComplete="new-password" />
    </AccountForm>
  );
}
