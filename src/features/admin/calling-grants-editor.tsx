import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { SearchableSelect } from "@/components/SearchableSelect";
import { formatCallingOptionLabel } from "@/lib/data/calling-planning-shared";
import { collectCallingGrantEdits } from "./calling-grant-draft";
import { saveCallingGrants } from "./calling-grants.functions";
import { callingGrantOptionsQuery, callingGrantsQuery } from "./calling-grants.queries";
import type { GrantEdit, GrantScope } from "./calling-grants.shared";
import { PeopleAdminDenied, PeopleAdminPage } from "./people-admin-ui";

type Option = { id: string; name: string; displayName?: string };
type Group = { name: string; options: Option[] };

export function CallingGrantsEditor({ by, id, onSelect }: {
  by: GrantScope["by"]; id?: string; onSelect: (id?: string) => void;
}) {
  const { data } = useSuspenseQuery(callingGrantOptionsQuery);
  const byCalling = by === "calling";
  const title = byCalling ? "Features by calling" : "Callings by feature";
  if (data.status !== "ready") return <PeopleAdminPage title={title}><PeopleAdminDenied /></PeopleAdminPage>;

  const callings = data.callings.map((calling) => ({
    id: calling.id, name: formatCallingOptionLabel(calling), displayName: calling.name,
  }));
  const features = data.categories.flatMap(({ options }) => options);
  const targets = byCalling ? callings : features;
  const groups = byCalling ? data.categories : [{ name: "Callings", options: callings }];
  const target = targets.find((option) => option.id === id);
  return (
    <PeopleAdminPage title={title}>
      {byCalling ? <Link to="/admin/feature-callings" search={{ feature: undefined }} className="underline">Callings by feature</Link>
        : <Link to="/admin/calling-features" search={{ calling: undefined }} className="underline">Features by calling</Link>}
      <form key={id ?? ""} className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        const selected = new FormData(event.currentTarget).get("target");
        if (typeof selected === "string") onSelect(selected || undefined);
      }}>
        <label className="grid gap-1">{byCalling ? "Calling" : "Feature"}
          <SearchableSelect name="target" options={targets} defaultValue={target?.id ?? ""} required
            placeholder={byCalling ? "Choose a calling" : "Choose a feature"} className="rounded border border-rule bg-paper p-2" />
        </label>
        <button type="submit" className="rounded border border-rule p-2">Load permissions</button>
      </form>
      {id && !target && <p>This {byCalling ? "calling" : "feature"} is unavailable.</p>}
      {target && <GrantChecklist key={target.id} scope={{ by, id: target.id }} groups={groups}
        sources={targets.filter((option) => option.id !== target.id)} />}
    </PeopleAdminPage>
  );
}

function GrantChecklist({ scope, groups, sources }: { scope: GrantScope; groups: Group[]; sources: Option[] }) {
  const client = useQueryClient();
  const { data } = useSuspenseQuery(callingGrantsQuery(scope));
  const [edits, setEdits] = useState<Record<string, boolean>>({});
  const [sourceId, setSourceId] = useState("");
  const save = useMutation({
    mutationFn: async (pending: GrantEdit[]) => {
      const result = await saveCallingGrants({ data: { scope, edits: pending } });
      if (result.error) throw new Error(result.error);
    },
    onSuccess: async () => {
      await client.invalidateQueries();
      setEdits({});
    },
  });
  const copy = useMutation({
    mutationFn: async (id: string) => {
      const result = await client.fetchQuery(callingGrantsQuery({ by: scope.by, id }));
      if (result.status !== "ready") throw new Error("Could not read these permissions.");
      return result.selected;
    },
    onSuccess: (selected) => {
      const baseline = client.getQueryData(callingGrantsQuery(scope).queryKey);
      if (baseline?.status !== "ready") return;
      const current = new Set(baseline.selected);
      const imported = new Set(selected);
      setEdits(Object.fromEntries(groups.flatMap(({ options }) => options.flatMap(({ id }) => {
        const checked = imported.has(id);
        return checked === current.has(id) ? [] : [[id, checked] as const];
      }))));
    },
  });

  if (data.status !== "ready") return <PeopleAdminDenied />;
  const granted = new Set(data.selected);
  const busy = save.isPending || copy.isPending;
  const pending = collectCallingGrantEdits(edits, granted);

  return (
    <form className="grid gap-4" onSubmit={(event) => {
      event.preventDefault();
      if (!busy && pending.length) save.mutate(pending);
    }}>
      {sources.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1">Copy from another {scope.by}
            <select value={sourceId} onChange={(event) => { setSourceId(event.currentTarget.value); copy.reset(); }}
              disabled={busy} className="rounded border border-rule bg-paper p-2">
              <option value="">Choose a {scope.by}</option>
              {sources.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <button type="button" disabled={busy || !sourceId} className="rounded border border-rule p-2" onClick={() => {
            if (pending.length && !window.confirm("Replace the changes you haven’t saved?")) return;
            copy.mutate(sourceId);
          }}>Copy to checklist</button>
          {copy.isError && <p role="alert" className="w-full text-danger">{copy.error.message}</p>}
          {copy.isSuccess && !save.isSuccess && <p role="status" className="w-full">Copied. Review the checklist before saving.</p>}
        </div>
      )}
      {groups.map(({ name, options }) => (
        <fieldset key={name} disabled={busy} className="rounded border border-rule bg-surface p-3">
          <legend className="px-1 font-medium">{name}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {options.map(({ id, name: label }) => (
              <label key={id} className="flex items-start gap-2 text-body">
                <input type="checkbox" checked={edits[id] ?? granted.has(id)} onChange={(event) => {
                  const enabled = event.currentTarget.checked;
                  setEdits((previous) => {
                    const next = { ...previous };
                    if (enabled === granted.has(id)) delete next[id];
                    else next[id] = enabled;
                    return next;
                  });
                }} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <button type="submit" disabled={busy || !pending.length} className="w-fit rounded bg-accent px-4 py-2 text-paper disabled:opacity-50">
        {save.isPending ? "Saving…" : "Save permissions"}
      </button>
      {save.isError && <p role="alert" className="text-danger">{save.error.message}</p>}
      {save.isSuccess && !pending.length && <p role="status">Saved.</p>}
    </form>
  );
}
