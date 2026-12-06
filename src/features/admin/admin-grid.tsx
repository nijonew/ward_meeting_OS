import { queryOptions, useQueryClient, useSuspenseQuery, type QueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AdminTableEditor } from "@/components/admin/AdminTableEditor";
import { announcementInboxQuery, announcementsKey } from "@/src/features/announcements/announcement.queries";
import { meetingDashboardKey } from "@/src/features/meetings/meeting.queries";
import { reminderKey } from "@/src/features/reminders/reminders.queries";
import { getAdminGrid, readAdminGridRows, writeAdminGridRow, type AdminGridRequest } from "./admin-grid.functions";

import { callingGrantKey } from "./calling-grants.queries";
import { peopleAdminKey } from "./people-admin.queries";

export function adminGridQuery(input: AdminGridRequest) {
  return queryOptions({
    queryKey: ["admin-grid-page", input.table, input.workspace],
    queryFn: () => getAdminGrid({ data: input }),
  });
}

export async function loadAdminGrid(client: QueryClient, input: AdminGridRequest) {
  const data = await client.fetchQuery(adminGridQuery(input));
  if (data.status === "ready") client.setQueryData(["admin-grid", input.table, input.workspace], data.grid);
  return data;
}

type Write = Parameters<typeof writeAdminGridRow>[0]["data"];

export function AdminGrid({ table, workspace }: AdminGridRequest) {
  const input = { table, workspace };
  const query = adminGridQuery(input);
  const { data } = useSuspenseQuery(query);
  const client = useQueryClient();

  async function write(operation: Write) {
    try {
      const result = await writeAdminGridRow({ data: operation });
      if (result.success) {
        void client.invalidateQueries({ queryKey: ["admin-grid-page", table], refetchType: "none" });
        void client.invalidateQueries({ queryKey: ["admin-grid", table], predicate: ({ queryKey }) => queryKey[2] !== workspace });
        if (table === "announcements") {
          for (const queryKey of [announcementsKey, ["calendar"], ["meetings"]]) void client.invalidateQueries({ queryKey });
        }
        if (table === "agenda_items") {
          void client.invalidateQueries(announcementInboxQuery);
          void client.invalidateQueries({ queryKey: meetingDashboardKey });
        }
        if (table === "people" || table === "callings") void client.invalidateQueries({ queryKey: peopleAdminKey });
        if (table === "calling_features") void client.invalidateQueries();
        if (table === "callings") void client.invalidateQueries({ queryKey: callingGrantKey });
        if (table === "reminders") void client.invalidateQueries({ queryKey: reminderKey });
        if (table === "meetings" || table === "sacrament_music") {
          for (const queryKey of [meetingDashboardKey, ["calendar"], ["meetings"], ["home", "public-program"]]) {
            void client.invalidateQueries({ queryKey });
          }
        }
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
          <AdminTableEditor key={`${workspace}:${table}`} table={table} cacheScope={workspace} userId={data.userId}
            columns={data.columns} fkOptions={data.fkOptions} rows={data.grid.rows}
            scopedFkOptions={data.grid.scopedFkOptions} reverseLookupValues={data.grid.reverseLookupValues}
            fetchRows={() => readAdminGridRows({ data: input })}
            onUpdate={(_table, id, patch) => write({ ...input, action: "update", id, patch })}
            onInsert={(_table, patch) => write({ ...input, action: "insert", patch })}
            onDelete={(_table, id) => write({ ...input, action: "delete", id })}
            deleteLabel={data.archivedOnDelete ? "Archive" : undefined} />
        </>
      ) : <p>{data.status === "missing" ? "This table is unavailable." : "Your account doesn’t have access to this table."}</p>}
    </section>
  );
}
