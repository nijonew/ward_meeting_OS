import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AdminTableEditor } from "@/components/admin/AdminTableEditor";
import { invalidateAnnouncementViews } from "@/src/features/announcements/announcement-cache";
import { invalidateWardEventViews } from "@/src/features/events/event-cache";
import { invalidateAgendaViews, invalidateMeetingAccessViews, invalidateMeetingSchedule } from "@/src/features/meetings/meeting-cache";
import { reminderKey } from "@/src/features/reminders/reminder-cache";
import { writeAdminGridRow, type AdminGridRequest } from "./admin-grid.functions";
import { invalidateAdminTableViews } from "./admin-grid-cache";
import { invalidateYouthActivitySchedule } from "../youth-activities/youth-activity-cache";

import { adminGridQuery } from "./admin-grid.queries";
import { callingGrantKey } from "./calling-grants.queries";
import { peopleAdminKey } from "./people-admin.queries";

type Write = Parameters<typeof writeAdminGridRow>[0]["data"];

export function AdminGrid({ table, workspace }: AdminGridRequest) {
  const input = { table, workspace };
  const query = adminGridQuery(input);
  const { data, isFetching } = useSuspenseQuery(query);
  const client = useQueryClient();

  async function write(operation: Write) {
    try {
      const result = await writeAdminGridRow({ data: operation });
      if (result.success) {
        void client.invalidateQueries({ queryKey: ["admin-grid", table], predicate: ({ queryKey }) => queryKey[2] !== workspace });
        if (table === "announcements") void invalidateAnnouncementViews(client);
        if (table === "agenda_items") void invalidateAgendaViews(client, "all");
        if (table === "people" || table === "callings") {
          void client.invalidateQueries({ queryKey: peopleAdminKey });
          void invalidateMeetingAccessViews(client);
        }
        if (table === "calling_features") void client.invalidateQueries();
        if (table === "callings") void client.invalidateQueries({ queryKey: callingGrantKey });
        if (table === "reminders" || table === "callings") void client.invalidateQueries({ queryKey: reminderKey });
        if (table === "meetings") void invalidateMeetingSchedule(client);
        if (table === "ward_events") void invalidateWardEventViews(client);
        if (table === "youth_activities") void invalidateYouthActivitySchedule(client);
        void invalidateAdminTableViews(client, table);
      }
      return result;
    } catch {
      return { error: "Could not save the table change." };
    }
  }

  return (
    <section className="grid gap-4">
      {workspace !== "music" && (
        <Link to={workspace === "admin" ? "/admin" : "/announcements"} className="w-fit underline">
          {workspace === "admin" ? "All tables" : "Manage announcements"}
        </Link>
      )}
      {data.status === "ready" ? (
        <>
          <h1 className="font-display text-3xl">{workspace === "music" ? "Sacrament meeting music planning" : data.label}</h1>
          <AdminTableEditor key={`${workspace}:${table}`} table={table} userId={data.userId}
            columns={data.columns} fkOptions={data.fkOptions} rows={data.grid.rows}
            scopedFkOptions={data.grid.scopedFkOptions} reverseLookupValues={data.grid.reverseLookupValues}
            isFetching={isFetching}
            updateRows={(update) => client.setQueryData(query.queryKey, (current) =>
              current?.status === "ready" ? { ...current, grid: { ...current.grid, rows: update(current.grid.rows) } } : current
            )}
            refresh={() => client.invalidateQueries({ queryKey: query.queryKey, exact: true })}
            onUpdate={(_table, id, patch) => write({ ...input, action: "update", id, patch })}
            onInsert={(_table, patch) => write({ ...input, action: "insert", patch })}
            onDelete={(_table, id) => write({ ...input, action: "delete", id })}
            deleteLabel={data.archivedOnDelete ? "Archive" : undefined} />
        </>
      ) : <p>{data.status === "missing" ? "This table is unavailable." : "Your account doesn’t have access to this table."}</p>}
    </section>
  );
}
