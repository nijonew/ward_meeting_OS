import { useMutation } from "@tanstack/react-query";

export function PushToClassesButton({ activityId, label, push }: { activityId: string; label: string; push: (id: string) => Promise<{ success: true } | { error: string }> }) {
  const overwrite = useMutation({ mutationFn: () => push(activityId) });
  const error = overwrite.isError ? "Could not overwrite the class activities."
    : overwrite.data && "error" in overwrite.data ? overwrite.data.error : null;

  return (
    <div className="flex flex-col items-start gap-0.5">
      <button
        type="button"
        onClick={() => overwrite.mutate()}
        disabled={overwrite.isPending}
        className="text-xs text-ink-muted hover:text-ink disabled:opacity-50"
        title={`Overwrite ${label}'s own activity on this date with this one`}
      >
        {overwrite.isPending ? "Overwriting..." : `Overwrite ${label}`}
      </button>
      {error && <span role="alert" className="text-[10px] text-danger">{error}</span>}
      {overwrite.data && "success" in overwrite.data && <span role="status" className="text-[10px] text-success">Overwrote {label}.</span>}
    </div>
  );
}
