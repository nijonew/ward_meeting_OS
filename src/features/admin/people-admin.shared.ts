import type { Feature } from "@/lib/supabase/session-user";

export const peopleAdminTools = [
  { id: "archived", feature: "table_admin_people", to: "/admin/archived-people", label: "Archived people" },
  { id: "verify", feature: "verify_logins", to: "/admin/verify-logins", label: "Verify logins" },
  { id: "callings", feature: "table_admin_callings", to: "/admin/person-callings", label: "Person callings" },
  { id: "merge", feature: "merge_people", to: "/admin/merge-people", label: "Merge duplicate people" },
] as const satisfies readonly { id: string; feature: Feature; to: string; label: string }[];

export type PeopleAdminTool = (typeof peopleAdminTools)[number]["id"];

export type CallingChange = { id: string; expected_holder_id: string | null; assign: boolean };

export type PeopleAdminWrite =
  | { action: "restore" | "delete"; id: string }
  | { action: "verify"; profileId: string; personId: string | null; name: string }
  | { action: "callings"; personId: string; changes: CallingChange[] }
  | { action: "merge"; keepId: string; removeId: string };
