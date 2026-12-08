import { createFileRoute } from "@tanstack/react-router";
import { Workspace } from "@/components/workspace";
import { identityOptions } from "@/lib/platform.queries";
import { pageHead } from "@/lib/platform";

export const Route = createFileRoute("/_authenticated/books")({
  validateSearch: (search: Record<string, unknown>): { org?: string } =>
    typeof search["org"] === "string" ? { org: search["org"] } : {},
  head: () =>
    pageHead(
      "Books",
      "Vermaak accounting with customer invoices, supplier bills and payments, bank reconciliation and essential financial statements.",
    ),
  loader: ({ context }) => context.queryClient.ensureQueryData(identityOptions),
  component: Page,
});
function Page() {
  const search = Route.useSearch();
  return <Workspace view="books" {...(search.org ? { selectedOrg: search.org } : {})} />;
}
