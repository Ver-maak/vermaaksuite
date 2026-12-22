import { createFileRoute } from "@tanstack/react-router";
import { Workspace } from "@/components/workspace";
import { identityOptions } from "@/lib/platform.queries";
import { pageHead } from "@/lib/platform";
import { parseBooksSearch } from "@/lib/books-nav";

export const Route = createFileRoute("/_authenticated/books")({
  validateSearch: parseBooksSearch,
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
  return <Workspace view="books" books={search} {...(search.org ? { selectedOrg: search.org } : {})} />;
}
