import { createFileRoute, notFound } from "@tanstack/react-router";
import { AdminArea } from "@/components/admin-panel";
import { staffStatusOptions } from "@/lib/admin.queries";
import { parseAdminSearch } from "@/lib/admin";

/** Vermaak staff only. Everyone else gets the same "not found" page as any unknown address. */
export const Route = createFileRoute("/_authenticated/admin")({
  validateSearch: parseAdminSearch,
  head: () => ({ meta: [{ title: "Operations · Vermaak" }, { name: "description", content: "Vermaak operations area for staff." }, { name: "robots", content: "noindex, nofollow" }] }),
  loader: async ({ context }) => {
    const status = await context.queryClient.fetchQuery(staffStatusOptions);
    if (!status.staff) throw notFound();
    return null;
  },
  component: Page,
});
function Page() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AdminArea
      search={search}
      onSearch={(changes, replace) =>
        void navigate({ to: ".", search: (current) => Object.fromEntries(Object.entries({ ...current, ...changes }).filter(([, value]) => value)), replace: Boolean(replace) })
      }
    />
  );
}
