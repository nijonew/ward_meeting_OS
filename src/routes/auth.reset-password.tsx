import { createFileRoute } from "@tanstack/react-router";
import { AccountField, AccountForm } from "../features/auth/account-form";
import { requestPasswordReset } from "../features/auth/account.functions";

export const Route = createFileRoute("/auth/reset-password")({
  head: () => ({ meta: [{ title: "Reset password" }] }),
  component: ResetPassword,
});

function ResetPassword() {
  return (
    <AccountForm title="Reset password" submitLabel="Send reset link"
      success="If there’s an account for that address, you’ll get an email with a reset link."
      submit={(form) => requestPasswordReset({ data: form })}>
      <AccountField label="Email" name="email" type="email" autoComplete="email" />
    </AccountForm>
  );
}
