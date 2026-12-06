import { createFileRoute } from "@tanstack/react-router";
import { CallingGrantsEditor } from "@/src/features/admin/calling-grants-editor";
import { loadCallingGrants } from "@/src/features/admin/calling-grants.queries";

export const Route = createFileRoute("/admin/feature-callings")({
  validateSearch: (search: Record<string, unknown>): { feature?: string } => ({
    feature: typeof search.feature === "string" ? search.feature : undefined,
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ location, context, deps }) => loadCallingGrants(context.queryClient, "feature", location.href, deps.feature),
  component: FeatureCallings,
});

function FeatureCallings() {
  const { feature } = Route.useSearch();
  const navigate = Route.useNavigate();
  return <CallingGrantsEditor by="feature" id={feature} onSelect={(id) => void navigate({ search: { feature: id } })} />;
}
