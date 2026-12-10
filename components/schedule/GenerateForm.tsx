import { useActionState } from "react";

type GenerateState = { error?: string; created?: number; skippedExisting?: number };
const initialState: GenerateState = {};

/**
 * Shared "Generate from active cadence rules through a date" form --
 * used by Meeting Schedule, Youth Activity Schedule, and Ward Event
 * Schedule alike. Only the action and labels differ per feature.
 */
export function GenerateForm({
  action,
  heading,
  itemLabelSingular,
  itemLabelPlural,
}: {
  action: (prevState: GenerateState, formData: FormData) => Promise<GenerateState>;
  heading: string;
  itemLabelSingular: string;
  itemLabelPlural: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <div className="rounded border border-rule bg-surface p-6">
      <h2 className="font-display text-display-m">{heading}</h2>
      <p className="mt-1 text-body text-ink-muted">
        Creates real {itemLabelPlural} from the active cadence rules above, for any dates that
        don&rsquo;t already have one. Safe to run again later, since existing ones are never
        duplicated.
      </p>

      <form action={formAction} className="mt-4 flex flex-wrap items-center gap-3">
        <label className="text-caption text-ink-muted">
          Through
          <input
            type="date"
            name="through_date"
            required
            className="ml-2 rounded border border-rule bg-paper px-2 py-1.5 text-caption text-ink"
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-accent px-4 py-2 text-caption font-medium text-paper transition-colors hover:bg-accent-deep disabled:opacity-50"
        >
          {pending ? "Generating..." : "Generate"}
        </button>
      </form>

      {state.error && <p className="mt-3 text-body text-danger">{state.error}</p>}
      {state.created !== undefined && (
        <p className="mt-3 text-body text-ink">
          Created {state.created} {state.created === 1 ? itemLabelSingular : itemLabelPlural}
          {state.skippedExisting ? ` (${state.skippedExisting} already existed and were skipped)` : ""}.
        </p>
      )}
    </div>
  );
}
