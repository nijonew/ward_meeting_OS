import { createFileRoute } from "@tanstack/react-router";
import { AccountField, AccountForm } from "../features/auth/account-form";
import { requestAccess } from "../features/auth/account.functions";

export const Route = createFileRoute("/auth/request-access")({
  head: () => ({ meta: [{ title: "Request access" }] }),
  component: RequestAccess,
});

function RequestAccess() {
  return (
    <AccountForm title="Request access" submitLabel="Request access"
      success="Check your email to confirm your address. A ward admin will verify your access after you sign in."
      submit={(form) => requestAccess({ data: form })}>
      <AccountField label="First name" name="firstName" autoComplete="given-name" />
      <AccountField label="Email" name="email" type="email" autoComplete="email" />
      <AccountField label="Password" name="password" type="password" autoComplete="new-password" />
      <AccountField label="Confirm password" name="confirm" type="password" autoComplete="new-password" />
    </AccountForm>
  );
}
