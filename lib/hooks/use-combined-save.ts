import { useCallback, useState } from "react";

export interface FormSaveState {
  pending: boolean;
  error: string | null;
  success: boolean;
}

/**
 * Aggregates pending/error/success state across several independent
 * <form id="..."> elements and submits all of them at once via the
 * browser's native form.requestSubmit() -- each form still owns its
 * own real mutation/server call, this only drives them from one
 * button and reports back a single combined status. Same technique
 * this app's own pre-migration "CombinedAgendaGrids"/"useCombinedSave"
 * used: requestSubmit() dispatches a real submit event, so each
 * form's own onSubmit handler fires exactly as if its own (now-hidden)
 * button had been clicked.
 */
export function useCombinedSave(formIds: string[]) {
  const [states, setStates] = useState<Record<string, FormSaveState>>({});

  const report = useCallback((formId: string, state: FormSaveState) => {
    setStates((previous) => ({ ...previous, [formId]: state }));
  }, []);

  const submit = useCallback(() => {
    for (const formId of formIds) {
      const form = document.getElementById(formId);
      if (form instanceof HTMLFormElement) form.requestSubmit();
    }
  }, [formIds]);

  const relevant = formIds.map((formId) => states[formId]).filter((s): s is FormSaveState => Boolean(s));
  const isPending = relevant.some((s) => s.pending);
  const firstError = relevant.find((s) => s.error)?.error ?? null;
  const isSuccess = relevant.length > 0 && !isPending && !firstError && relevant.every((s) => s.success);

  return { submit, report, isPending, error: firstError, isSuccess };
}
