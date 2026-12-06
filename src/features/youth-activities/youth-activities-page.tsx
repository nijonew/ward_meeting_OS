import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ActivitiesTable } from "@/components/youth-activities/ActivitiesTable";
import { AddActivityForm } from "@/components/youth-activities/AddActivityForm";
import type { ActivityView } from "@/lib/data/activity-view-data";
import { changeYouthActivity, getYouthActivityView } from "./youth-activities.functions";

import { activityPages, viewQuery } from "./youth-activity-view.queries";

export function YouthActivitiesPage({ view, readOnly }: { view: ActivityView; readOnly: boolean }) {
  const { data } = useSuspenseQuery(viewQuery(view, readOnly));
  const client = useQueryClient();
  const scope = readOnly ? "view" : "planning";

  async function change(action: string, form = new FormData(), id?: string) {
    form.set("action", action);
    if (id) form.set("id", id);
    try {
      const result = await changeYouthActivity({ data: form });
      await Promise.all([
        client.invalidateQueries({ queryKey: ["youth-activities"] }),
        client.invalidateQueries({ queryKey: ["class-activity-grid"] }),
        client.invalidateQueries({ queryKey: ["class-activity-page"], refetchType: "none" }),
        client.invalidateQueries({ queryKey: ["youth-activity-view"], refetchType: "none" }),
        client.invalidateQueries({ queryKey: ["scheduled-events"] }),
        client.invalidateQueries({ queryKey: ["calendar"] }),
      ]);
      return "error" in result && result.error ? { error: result.error } as const : { success: true } as const;
    } catch {
      return { error: "Could not save the activity." } as const;
    }
  }

  const page = activityPages[view];

  return (
    <section className="grid gap-4">
      <Link to="/youth-activities" search={{ readonly: readOnly ? 1 : undefined }} className="w-fit underline">Youth activities</Link>
      <h1 className="font-display text-3xl">{page.title}</h1>
      {data.status !== "ready" ? <p>An admin needs to verify your account before you can see youth activities.</p> : (
        <>
          {data.canManage && <AddActivityForm groupName={page.group} add={(form) => change("add", form)} />}
          <ActivitiesTable key={`${view}:${scope}`} activities={data.rows} view={view} cacheScope={scope} showEditLinks={data.canManage && view === "upcoming"}
            showGroupColumn={view === "upcoming"} showPlanningGroupColumn
            showOverwriteColumn={data.canManage && view !== "upcoming"} editable={data.canManage && view !== "upcoming"}
            deletable={data.canManage} storageKey={`activities-${view}`} userId={data.userId} actions={{
              fetch: async (requested) => {
                const current = await getYouthActivityView({ data: { view: requested, readonly: readOnly } });
                return current.status === "ready" ? current.rows : [];
              },
              save: (form) => change("save", form),
              add: (form) => change("add", form),
              remove: (id) => change("delete", undefined, id),
              push: (id) => change("push", undefined, id),
            }} />
        </>
      )}
    </section>
  );
}
