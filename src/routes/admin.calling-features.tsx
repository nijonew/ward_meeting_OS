import { createFileRoute } from "@tanstack/react-router";
import { CallingGrantsEditor } from "@/src/features/admin/calling-grants-editor";
import { loadCallingGrants } from "@/src/features/admin/calling-grants.queries";

export const Route = createFileRoute("/admin/calling-features")({
  validateSearch: (search: Record<string, unknown>): { calling?: string } => ({
    calling: typeof search.calling === "string" ? search.calling : undefined,
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ location, context, deps }) => loadCallingGrants(context.queryClient, "calling", location.href, deps.calling),
  component: CallingFeatures,
});

function CallingFeatures() {
  const { calling } = Route.useSearch();
  const navigate = Route.useNavigate();
  return <CallingGrantsEditor by="calling" id={calling} onSelect={(id) => void navigate({ search: { calling: id } })} />;
}
