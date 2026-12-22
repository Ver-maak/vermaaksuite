import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { FileX2 } from "lucide-react";
import { InvoiceOutput, InvoicePaper } from "@/components/invoice-document";
import { getSharedInvoice } from "@/lib/books-daily.functions";

export const Route = createFileRoute("/invoice/$token")({
  loader: async ({ params }) => (/^[0-9a-f]{64}$/.test(params.token) ? await getSharedInvoice({ data: { token: params.token } }) : null),
  head: () => ({
    meta: [
      { title: "Invoice | Vermaak Enterprise Cloud" },
      { name: "description", content: "View your invoice securely." },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: SharedInvoice,
  errorComponent: Failure,
  notFoundComponent: Unavailable,
});
function Unavailable() {
  return (
    <main className="shared-invoice">
      <div className="empty-state">
        <FileX2 />
        <h1>This invoice link is not available</h1>
        <p>The link may have expired or been switched off. Ask the business that sent it for a new one.</p>
      </div>
    </main>
  );
}
function Failure({ reset }: ErrorComponentProps) {
  return (
    <main className="shared-invoice">
      <div className="empty-state">
        <FileX2 />
        <h1>This invoice could not be loaded</h1>
        <p>Please try again in a moment.</p>
        <button className="shared-retry" onClick={() => reset()}>
          Try again
        </button>
      </div>
    </main>
  );
}
function SharedInvoice() {
  const document = Route.useLoaderData();
  if (!document) return <Unavailable />;
  return (
    <main className="shared-invoice">
      <div className="shared-invoice-bar">
        <span>
          Invoice from <strong>{document.business.name}</strong>
        </span>
        <div>
          <InvoiceOutput document={document} />
        </div>
      </div>
      <InvoicePaper document={document} />
      <p className="shared-invoice-note">Shared securely with Vermaak Books. Do not forward this link to people who should not see this invoice.</p>
    </main>
  );
}
