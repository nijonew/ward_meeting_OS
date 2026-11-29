"use client";

import { useRef, useState, useTransition, useActionState } from "react";
import { saveFeatureCallings, getCallingIdsForImport } from "@/app/admin/feature-callings/actions";
import { formatCallingOptionLabel, type CallingOption } from "@/lib/data/calling-planning-shared";
import type { FeatureCatalogItem } from "@/lib/data/calling-features";

const initialState: { error?: string; success?: boolean } = {};

/**
 * The calling checklist for one feature -- the inverse of
 * `CallingFeaturesForm.tsx` (2026-11-28, the user's own request), same
 * dirty-tracking/"Save All Changes"/Saving-Saved pattern and the same
 * "Import ... from another ..." clone mechanic, just swapped which
 * side is fixed (the feature, carried as a hidden field) and which
 * side is the checklist (callings, one checkbox each).
 *
 * `otherFeatures` already excludes the current feature (done by the
 * page before this renders), matching `otherCallings`'s own precedent
 * in `CallingFeaturesForm.tsx`.
 */
export function FeatureCallingsForm({
  featureKey,
  featureLabel,
  callingOptions,
  grantedCallingIds,
  otherFeatures,
}: {
  featureKey: string;
  featureLabel: string;
  callingOptions: CallingOption[];
  grantedCallingIds: Set<string>;
  otherFeatures: FeatureCatalogItem[];
}) {
  const [state, formAction, pending] = useActionState(saveFeatureCallings, initialState);
  const [dirty, setDirty] = useState(false);

  // Reset "dirty" the moment a save completes, during render rather
  // than an effect -- same convention as CallingFeaturesForm.tsx.
  const [lastHandledState, setLastHandledState] = useState(state);
  if (state !== lastHandledState) {
    setLastHandledState(state);
    if (state.success && dirty) setDirty(false);
  }

  // Every rendered checkbox registers itself here by calling id, so
  // Import can set `.checked` directly without turning this form's
  // fields controlled.
  const checkboxRefs = useRef(new Map<string, HTMLInputElement>());
  const [importFrom, setImportFrom] = useState("");
  const [importPending, startImportTransition] = useTransition();
  const [importMessage, setImportMessage] = useState<{ text: string; isError: boolean } | null>(null);

  const runImport = () => {
    if (!importFrom) return;
    const sourceLabel = otherFeatures.find((f) => f.key === importFrom)?.label ?? "that feature";
    if (
      !window.confirm(
        `Replace every checkbox below with ${sourceLabel}'s current callings? This doesn't save until you click Save Changes.`
      )
    ) {
      return;
    }
    startImportTransition(async () => {
      const result = await getCallingIdsForImport(importFrom);
      if (result.error) {
        setImportMessage({ text: result.error, isError: true });
        return;
      }
      const ids = new Set(result.ids ?? []);
      for (const [callingId, input] of checkboxRefs.current) {
        input.checked = ids.has(callingId);
      }
      setDirty(true);
      setImportMessage({ text: `Imported from ${sourceLabel}. Review below, then Save Changes.`, isError: false });
    });
  };

  return (
    <form key={featureKey} action={formAction} onChange={() => setDirty(true)} className="flex flex-col gap-6">
      <input type="hidden" name="feature_key" value={featureKey} />

      {otherFeatures.length > 0 && (
        <div className="rounded border border-rule bg-surface p-4">
          <h3 className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
            Import callings from another feature
          </h3>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <select
              value={importFrom}
              onChange={(e) => setImportFrom(e.target.value)}
              className="min-w-[18rem] rounded border border-rule bg-paper px-2 py-1.5 text-sm text-ink"
            >
              <option value="" disabled>
                Choose a feature&hellip;
              </option>
              {otherFeatures.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!importFrom || importPending}
              onClick={runImport}
              className="rounded border border-rule px-3 py-1.5 text-xs text-ink hover:bg-ink/5 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {importPending ? "Importing..." : "Import"}
            </button>
          </div>
          {importMessage && (
            <p className={`mt-2 text-xs ${importMessage.isError ? "text-danger" : "text-ink-muted"}`}>{importMessage.text}</p>
          )}
        </div>
      )}

      <div className="rounded border border-rule bg-surface p-4">
        <h3 className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">Callings</h3>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {callingOptions.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                name="calling"
                value={c.id}
                defaultChecked={grantedCallingIds.has(c.id)}
                ref={(el) => {
                  if (el) checkboxRefs.current.set(c.id, el);
                  else checkboxRefs.current.delete(c.id);
                }}
                className="h-4 w-4 rounded border-rule"
              />
              {formatCallingOptionLabel(c)}
            </label>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={!dirty || pending}
          className="rounded bg-accent px-4 py-2 text-sm font-medium text-paper transition-colors hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? "Saving..." : `Save Changes for ${featureLabel}`}
        </button>
        {state.error && <p className="text-sm text-danger">{state.error}</p>}
        {!pending && !dirty && state.success && !state.error && <p className="text-sm text-success">Saved.</p>}
      </div>
    </form>
  );
}
