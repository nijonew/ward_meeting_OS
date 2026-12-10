import { useState } from "react";
import type { ScheduleRule } from "@/lib/data/meeting-schedule-service";
import { RuleForm } from "@/components/schedule/AddRuleForm";
import { describeCadence } from "@/components/schedule/CadenceFields";

function formatTime(t: string) {
  const [h, m] = t.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
}

type FormResult = { success?: true; error?: string };
type Mode = { kind: "blank" } | { kind: "copy"; rule: ScheduleRule } | { kind: "edit"; rule: ScheduleRule };

export function RulesManager({
  rules,
  meetingTypes,
  onAdd,
  onUpdate,
  onDelete,
  onToggle,
}: {
  rules: ScheduleRule[];
  meetingTypes: { slug: string; name: string }[];
  onAdd: (formData: FormData) => Promise<FormResult>;
  onUpdate: (id: string, formData: FormData) => Promise<FormResult>;
  onDelete: (id: string) => Promise<FormResult>;
  onToggle: (id: string, active: boolean) => Promise<FormResult>;
}) {
  const [mode, setMode] = useState<Mode>({ kind: "blank" });
  const [formKey, setFormKey] = useState(0);

  const resetForm = () => {
    setMode({ kind: "blank" });
    setFormKey((k) => k + 1);
  };

  return (
    <div className="overflow-x-auto rounded border border-rule bg-surface p-6">
      <h2 className="font-display text-display-m">Cadence</h2>

      {rules.length > 0 && (
        <table className="mt-4 w-full min-w-[640px] text-body">
          <thead>
            <tr className="border-b border-rule text-left font-mono text-[10px] uppercase tracking-wider text-ink-muted/70">
              <th className="pb-2 pr-3">Meeting Type</th>
              <th className="pb-2 pr-3">Schedule</th>
              <th className="pb-2 pr-3">Time</th>
              <th className="pb-2 pr-3">Duration</th>
              <th className="pb-2 pr-3">Active</th>
              <th className="pb-2" />
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.id} className="border-b border-rule/40 last:border-0">
                <td className="py-2 pr-3 text-ink">{r.meeting_type_name}</td>
                <td className="py-2 pr-3 text-ink-muted">{describeCadence(r)}</td>
                <td className="py-2 pr-3 text-ink-muted">{formatTime(r.time_of_day)}</td>
                <td className="py-2 pr-3 text-ink-muted">{r.duration_minutes} min</td>
                <td className="py-2 pr-3">
                  <button
                    type="button"
                    onClick={() => onToggle(r.id, r.active)}
                    className={[
                      "font-mono text-[10px] uppercase tracking-wider",
                      r.active ? "text-success" : "text-ink-muted/50",
                    ].join(" ")}
                  >
                    {r.active ? "Active" : "Paused"}
                  </button>
                </td>
                <td className="py-2">
                  <span className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMode({ kind: "edit", rule: r });
                        setFormKey((k) => k + 1);
                      }}
                      className="text-caption text-ink-muted hover:text-ink"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode({ kind: "copy", rule: r });
                        setFormKey((k) => k + 1);
                      }}
                      className="text-caption text-ink-muted hover:text-ink"
                    >
                      Copy
                    </button>
                    <button type="button" onClick={() => onDelete(r.id)} className="text-caption text-danger/70 hover:text-danger">
                      Delete
                    </button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <RuleForm
        key={formKey}
        meetingTypes={meetingTypes}
        initialValues={mode.kind === "blank" ? undefined : mode.rule}
        submitLabel={mode.kind === "edit" ? "Save Changes" : "Add Rule"}
        onSubmit={(formData) => (mode.kind === "edit" ? onUpdate(mode.rule.id, formData) : onAdd(formData))}
        onSuccess={resetForm}
        onCancel={mode.kind === "blank" ? undefined : resetForm}
      />
      {mode.kind !== "blank" && (
        <p className="mt-2 text-[11px] text-ink-muted/60">
          {mode.kind === "edit" ? "Editing the rule above." : "Copying the rule above as a starting point for a new one."}
        </p>
      )}
    </div>
  );
}
