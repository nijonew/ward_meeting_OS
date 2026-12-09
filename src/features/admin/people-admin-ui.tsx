import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { changePeopleAdmin } from "./people-admin.functions";
import { refreshPeopleAdmin } from "./people-admin.queries";
import type { PeopleAdminWrite } from "./people-admin.shared";

export function PeopleAdminPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-4">
      <Link className="underline" to="/admin">Table admin</Link>
      <h1 className="font-display text-display-l">{title}</h1>
      {children}
    </section>
  );
}

export function PeopleAdminDenied() {
  return <p>Your account doesn’t have access to this tool.</p>;
}

export function usePeopleAdminWrite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (data: PeopleAdminWrite) => {
      const result = await changePeopleAdmin({ data });
      if (result.error) throw new Error(result.error);
    },
    onSuccess: () => refreshPeopleAdmin(client),
  });
}
