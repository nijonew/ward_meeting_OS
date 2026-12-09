import { useMutation } from "@tanstack/react-query";
import type { ReactNode } from "react";

interface AccountFormProps {
  title: string;
  submitLabel: string;
  success: string;
  submit: (form: FormData) => Promise<{ error?: string; success?: boolean }>;
  children: ReactNode;
}

export function AccountForm({ title, submitLabel, success, submit, children }: AccountFormProps) {
  const mutation = useMutation({ mutationFn: submit });
  const error = mutation.data?.error ?? (mutation.isError ? "Could not submit the form. Try again." : undefined);
  return (
    <section className="mx-auto w-full max-w-sm">
      <h1 className="font-display text-display-l">{title}</h1>
      {mutation.data?.success ? (
        <p role="status" className="mt-4">{success}</p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            mutation.mutate(new FormData(event.currentTarget));
          }}
          className="mt-6 flex flex-col gap-3"
        >
          {children}
          <button className="rounded bg-accent px-3 py-2 font-semibold text-paper" disabled={mutation.isPending}>
            {mutation.isPending ? "Submitting…" : submitLabel}
          </button>
          {error && <p role="alert" className="text-danger">{error}</p>}
        </form>
      )}
    </section>
  );
}

export function AccountField({ label, name, type = "text", autoComplete }: {
  label: string;
  name: string;
  type?: "text" | "email" | "password";
  autoComplete: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      {label}
      <input
        className="rounded border border-rule bg-surface px-3 py-2"
        name={name}
        type={type}
        autoComplete={autoComplete}
        minLength={type === "password" ? 8 : undefined}
        required
      />
    </label>
  );
}
