import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { SPECIAL_FORMATS } from "@/lib/data/sacrament-constants";
import { TemplateEditor } from "./template-editor";
import { meetingAgendaTemplateQuery } from "./templates.queries";
import { PlanningForm, type Save } from "./planning-form";
import type { FormSaveState } from "@/lib/hooks/use-combined-save";

/**
 * Everything about a meeting's own template -- pick which format/
 * elements it starts from, add/remove/reorder/slot-count elements,
 * save the current arrangement as the new default -- consolidated
 * into one collapsed-by-default pane, 2026-12-09 (the user's own
 * request: these controls "dominate the top of the page," spread
 * across a format select, a plain link, and a second page entirely).
 *
 * Collapsed by default so it reads as one compact line, not a block
 * -- the actual element editor (and its own data fetch) only mounts
 * once expanded. `format`'s own <form>, though, stays mounted the
 * whole time either way: it's part of the page's combined "Save All
 * Changes" button (`useCombinedSave` finds it by id and calls
 * `requestSubmit()` on it directly), which would silently skip it if
 * it weren't in the DOM while this pane happened to be collapsed. CSS
 * visibility (the wrapping `hidden` class) hides it without
 * unmounting it -- `getElementById`/`requestSubmit()` both still work
 * on a `display:none` form.
 */
export function TemplatePane({ id, format }: {
  id: string;
  format?: { formId: string; current: string; save: Save; onStateChange: (state: FormSaveState) => void };
}) {
  const [open, setOpen] = useState(false);
  const query = meetingAgendaTemplateQuery(id);
  const { data, isPending, isError } = useQuery({ ...query, enabled: open });
  const formatLabel = format && SPECIAL_FORMATS.find(({ value }) => value === format.current)?.label;

  return (
    <section className="rounded border border-rule bg-surface">
      <button type="button" onClick={() => setOpen((previous) => !previous)} aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-body font-medium text-ink">
        <span>Template{formatLabel ? ` — ${formatLabel}` : ""}</span>
        <span aria-hidden className="text-ink-muted">{open ? "Hide" : "Edit"}</span>
      </button>
      <div className={open ? "flex flex-col gap-3 border-t border-rule p-3" : "hidden"}>
        {format && (
          <PlanningForm key={format.current} id={id} formId={format.formId} hideActions
            onStateChange={format.onStateChange} save={format.save}>
            <label className="grid gap-1 text-body">Meeting format
              <select name="special_format" defaultValue={format.current} className="rounded border border-rule bg-surface px-2 py-2">
                {SPECIAL_FORMATS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <p className="text-body text-ink-muted">Adds missing agenda and program items for this format. Existing assignments stay in place.</p>
          </PlanningForm>
        )}
        {open && (
          <>
            {isPending && <p className="text-body text-ink-muted">Loading agenda elements…</p>}
            {isError && <p role="alert" className="text-body text-danger">Could not load agenda elements.</p>}
            {data?.status === "ready" && (
              <>
                {data.canEditDefaults && (
                  <Link to="/admin/meeting-templates" search={{ type: data.meeting.slug, format: undefined }} className="w-fit text-body underline">
                    Default templates
                  </Link>
                )}
                <TemplateEditor scope={{ meetingId: id }} queryKey={query.queryKey} included={data.included} available={data.available} />
              </>
            )}
            {data && data.status !== "ready" && <p className="text-body">You don’t have access to edit this agenda.</p>}
          </>
        )}
      </div>
    </section>
  );
}
