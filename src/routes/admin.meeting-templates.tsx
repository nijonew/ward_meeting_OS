import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { SPECIAL_FORMATS } from "@/lib/data/sacrament-constants";
import { PeopleAdminDenied, PeopleAdminPage } from "@/src/features/admin/people-admin-ui";
import { TemplateEditor } from "@/src/features/meetings/template-editor";
import { templateSearch } from "@/src/features/meetings/template.shared";
import { defaultMeetingTemplateQuery } from "@/src/features/meetings/templates.queries";

export const Route = createFileRoute("/admin/meeting-templates")({
  validateSearch: templateSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ location, context, deps }) => {
    const result = await context.queryClient.fetchQuery(defaultMeetingTemplateQuery(deps));
    if (result.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: MeetingTemplates,
});

function MeetingTemplates() {
  const search = Route.useSearch();
  const query = defaultMeetingTemplateQuery(search);
  const { data } = useSuspenseQuery(query);
  return (
    <PeopleAdminPage title="Default meeting templates">
      {data.status === "empty" ? <p>No meeting types configured.</p> : data.status !== "ready" ? <PeopleAdminDenied /> : (
        <>
          <nav aria-label="Meeting type" className="flex flex-wrap gap-2">
            {data.types.map(({ id, name, slug }) => (
              <Link key={id} to="/admin/meeting-templates" search={{ type: slug, format: undefined }}
                aria-current={id === data.selected.id ? "page" : undefined} className="rounded border border-rule p-2">{name}</Link>
            ))}
          </nav>
          {data.format && (
            <nav aria-label="Meeting format" className="flex flex-wrap gap-2">
              {SPECIAL_FORMATS.map(({ value, label }) => (
                <Link key={value} to="/admin/meeting-templates" search={{ type: data.selected.slug, format: value }}
                  aria-current={value === data.format ? "page" : undefined} className="rounded border border-rule p-2 text-body">{label}</Link>
              ))}
            </nav>
          )}
          <TemplateEditor key={`${data.selected.id}:${data.format ?? ""}`} scope={{ typeId: data.selected.id, format: data.format }}
            queryKey={query.queryKey} included={data.included} available={data.available} />
        </>
      )}
    </PeopleAdminPage>
  );
}
