import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { SearchableSelect } from "@/components/SearchableSelect";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import type { UnverifiedProfile } from "@/lib/data/profile-verification-shared";
import { PeopleAdminDenied, PeopleAdminPage, usePeopleAdminWrite } from "@/src/features/admin/people-admin-ui";
import { loadPeopleAdmin, peopleAdminQuery } from "@/src/features/admin/people-admin.queries";

export const Route = createFileRoute("/admin/verify-logins")({
  loader: async ({ location, context }) => { await loadPeopleAdmin(context.queryClient, "verify", location.href); },
  component: VerifyLogins,
});

function VerifyLogins() {
  const { data } = useSuspenseQuery(peopleAdminQuery("verify"));
  return (
    <PeopleAdminPage title="Verify logins">
      {data.status !== "ready" || data.tool !== "verify" ? <PeopleAdminDenied /> : (
        <>
          {data.profiles.length ? <ul className="grid gap-3">
            {data.profiles.map((profile) => <VerifyRow key={profile.id} profile={profile} people={data.people} />)}
          </ul> : <p>No logins waiting for verification.</p>}
          <section className="grid gap-2">
            <h2 className="font-display text-display-m">Verified logins</h2>
            {data.verified.length ? (
              <table className="w-full text-left text-body">
                <thead><tr><th>Person</th><th>Email</th><th>Signed up</th></tr></thead>
                <tbody>{data.verified.map((profile) => (
                  <tr key={profile.personId} className="border-t border-rule">
                    <td className="py-2">{profile.personName}</td>
                    <td>{profile.email ?? "Unavailable"}</td>
                    <td>{profile.signedUpAt ? formatAnnouncementDate(profile.signedUpAt.slice(0, 10)) : "Unavailable"}</td>
                  </tr>
                ))}</tbody>
              </table>
            ) : <p>No verified logins.</p>}
          </section>
        </>
      )}
    </PeopleAdminPage>
  );
}

function VerifyRow({ profile, people }: { profile: UnverifiedProfile; people: { id: string; name: string }[] }) {
  const verify = usePeopleAdminWrite();
  return (
    <li className="grid gap-2 rounded border border-rule bg-surface p-4">
      <p>{profile.display_name || profile.email || "Unnamed login"}</p>
      {profile.display_name && profile.email && <p className="text-body text-ink-muted">{profile.email}</p>}
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault();
        if (verify.isPending) return;
        const form = new FormData(event.currentTarget);
        verify.mutate({
          action: "verify", profileId: profile.id, personId: String(form.get("person") || "") || null,
          name: String(form.get("name") || ""),
        });
      }}>
        <label className="grid gap-1 text-body">Existing person
          <SearchableSelect name="person" options={people} defaultValue="" placeholder="Choose a person"
            className="rounded border border-rule bg-paper p-2" />
        </label>
        <label className="grid gap-1 text-body">Or enter a new name
          <input name="name" className="rounded border border-rule bg-paper p-2" />
        </label>
        <button type="submit" disabled={verify.isPending} className="rounded border border-rule p-2">Link login</button>
        {verify.isError && <p role="alert" className="w-full text-danger">{verify.error.message}</p>}
      </form>
    </li>
  );
}
