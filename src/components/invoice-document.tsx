import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Copy, Download, Link2, LoaderCircle, Mail, MessageCircle, Printer, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/books";
import { linkState, shareMessage, whatsappLink, type InvoiceDetail, type InvoiceDocument } from "@/lib/books-daily";
import { createShareLink, logInvoiceShared, revokeShareLink } from "@/lib/books-daily.functions";
import { invoicePdf, receiptPdf } from "@/lib/invoice-pdf";
import { deliverFile } from "./books-list";

const stamp = (document: InvoiceDocument) =>
  document.invoice.status === "void" ? "Cancelled" : document.invoice.status === "draft" ? "Draft" : document.invoice.paymentStatus === "paid" ? "Paid" : "";

/** The invoice as the customer sees it: on screen, in print and on the shared link. */
export function InvoicePaper({ document }: { document: InvoiceDocument }) {
  const { business, customer, invoice, lines } = document;
  const money = (value: number) => formatMoney(value, invoice.currency);
  const hasTax = invoice.tax > 0 || lines.some((line) => line.taxLabel);
  const hasDiscount = lines.some((line) => line.discountRate > 0);
  const state = stamp(document);
  return (
    <article className="invoice-paper">
      <header>
        <div>
          {business.logo && <img src={business.logo} alt={`${business.name} logo`} className="invoice-logo" />}
          <strong>{business.name}</strong>
          {business.address && <p className="pre">{business.address}</p>}
          {business.phone && <p>{business.phone}</p>}
          {business.email && <p>{business.email}</p>}
          {business.tin && <p>TIN: {business.tin}</p>}
          {business.vatNumber && <p>VAT No: {business.vatNumber}</p>}
        </div>
        <div className="invoice-paper-title">
          <h2>Invoice</h2>
          <strong>{invoice.number}</strong>
          {state && <span className={`paper-stamp ${state.toLowerCase()}`}>{state}</span>}
        </div>
      </header>
      <section className="invoice-paper-parties">
        <div>
          <small>Bill to</small>
          <strong>{customer.name}</strong>
          {customer.address && <p className="pre">{customer.address}</p>}
          {customer.telephone && <p>{customer.telephone}</p>}
          {customer.email && <p>{customer.email}</p>}
          {customer.tin && <p>TIN: {customer.tin}</p>}
        </div>
        <dl>
          <div>
            <dt>Invoice date</dt>
            <dd>{invoice.issueDate}</dd>
          </div>
          <div>
            <dt>Due date</dt>
            <dd>{invoice.dueDate}</dd>
          </div>
          {invoice.reference && (
            <div>
              <dt>Reference</dt>
              <dd>{invoice.reference}</dd>
            </div>
          )}
        </dl>
      </section>
      <table className="invoice-paper-lines">
        <thead>
          <tr>
            <th>Description</th>
            <th>Qty</th>
            <th>Unit price</th>
            {hasDiscount && <th>Discount</th>}
            {hasTax && <th>VAT</th>}
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <tr key={index}>
              <td data-label="Description">{line.description}</td>
              <td data-label="Qty">{line.quantity}</td>
              <td data-label="Unit price">{money(line.unitPrice)}</td>
              {hasDiscount && <td data-label="Discount">{line.discountRate}%</td>}
              {hasTax && <td data-label="VAT">{line.taxLabel || "—"}</td>}
              <td data-label="Amount">{money(line.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <section className="invoice-paper-foot">
        <div>
          {business.paymentInstructions && (
            <>
              <small>Payment instructions</small>
              <p className="pre">{business.paymentInstructions}</p>
            </>
          )}
          {invoice.notes && (
            <>
              <small>Notes</small>
              <p className="pre">{invoice.notes}</p>
            </>
          )}
        </div>
        <dl>
          <div>
            <dt>Subtotal</dt>
            <dd>{money(invoice.subtotal)}</dd>
          </div>
          {hasTax && (
            <div>
              <dt>VAT</dt>
              <dd>{money(invoice.tax)}</dd>
            </div>
          )}
          <div className="strong">
            <dt>Total</dt>
            <dd>{money(invoice.total)}</dd>
          </div>
          <div>
            <dt>Paid</dt>
            <dd>{money(invoice.paid)}</dd>
          </div>
          <div className="strong">
            <dt>Balance due</dt>
            <dd>{money(Math.max(0, invoice.total - invoice.paid))}</dd>
          </div>
        </dl>
      </section>
    </article>
  );
}

/** Print and PDF buttons for one invoice. Printing shows only the invoice, not the app around it. */
export function InvoiceOutput({ document }: { document: InvoiceDocument }) {
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    const timer = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);
  return (
    <>
      <Button variant="outline" onClick={() => setPrinting(true)}>
        <Printer />
        Print
      </Button>
      <Button
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await deliverFile(await invoicePdf(document), `Invoice ${document.invoice.number}.pdf`);
          } catch {
            toast.error("The PDF could not be created. Please try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <LoaderCircle className="animate-spin" /> : <Download />}
        Download PDF
      </Button>
      {printing &&
        createPortal(
          <div className="print-root">
            <InvoicePaper document={document} />
          </div>,
          globalThis.document.body,
        )}
    </>
  );
}

/** Payments recorded against the invoice, each with a downloadable receipt. */
export function ReceiptList({ detail }: { detail: InvoiceDetail }) {
  const [busy, setBusy] = useState("");
  if (!detail.payments.length) return null;
  const currency = detail.invoice.currency;
  return (
    <section className="invoice-side-section">
      <h3>Payments received</h3>
      <ul className="receipt-list">
        {detail.payments.map((payment) => (
          <li key={payment.id}>
            <span>
              <strong>{formatMoney(payment.amount, currency)}</strong>
              <small>
                {payment.date} · {payment.account}
                {payment.reference ? ` · ${payment.reference}` : ""}
              </small>
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={busy === payment.id}
              onClick={async () => {
                setBusy(payment.id);
                try {
                  await deliverFile(await receiptPdf(detail.document, payment), `Receipt RCT-${String(payment.receiptNumber).padStart(5, "0")}.pdf`);
                } catch {
                  toast.error("The receipt could not be created. Please try again.");
                } finally {
                  setBusy("");
                }
              }}
            >
              {busy === payment.id ? <LoaderCircle className="animate-spin" /> : <Download />}
              Receipt PDF
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const eventText: Record<string, string> = {
  link_created: "created a customer link",
  link_revoked: "switched off a customer link",
  shared_whatsapp: "opened WhatsApp to send the invoice",
  viewed: "viewed the invoice through a link",
};
const when = (value: string) => new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Secure customer links, WhatsApp sharing and the sent-and-viewed history of one invoice. */
export function SharePanel({ organisationId, legalEntityId, detail, canManage }: { organisationId: string; legalEntityId: string; detail: InvoiceDetail; canManage: boolean }) {
  const create = useServerFn(createShareLink);
  const revoke = useServerFn(revokeShareLink);
  const log = useServerFn(logInvoiceShared);
  const queryClient = useQueryClient();
  const [days, setDays] = useState(30);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const scope = { organisationId, legalEntityId };
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["organisation", organisationId, "books", legalEntityId, "invoice", detail.invoice.id] });
  async function run(task: () => Promise<unknown>, fallback: string) {
    setBusy(true);
    try {
      await task();
      await refresh();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : fallback);
    } finally {
      setBusy(false);
    }
  }
  const message = url ? shareMessage(detail.document, url, formatMoney) : "";
  return (
    <section className="invoice-side-section">
      <h3>Share with your customer</h3>
      {canManage ? (
        <>
          <div className="share-create">
            <label>
              Link works for
              <select aria-label="Link expiry" value={days} onChange={(event) => setDays(Number(event.target.value))}>
                {[7, 14, 30, 60, 90].map((value) => (
                  <option key={value} value={value}>
                    {value} days
                  </option>
                ))}
              </select>
            </label>
            <Button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const result = await create({ data: { ...scope, invoiceId: detail.invoice.id, days } });
                  setUrl(`${window.location.origin}/invoice/${result.token}`);
                  toast.success("Customer link created");
                }, "The link could not be created.")
              }
            >
              {busy ? <LoaderCircle className="animate-spin" /> : <Link2 />}
              Create customer link
            </Button>
          </div>
          {url && (
            <div className="share-result">
              <p>Copy this link now. For safety it is not shown again.</p>
              <input readOnly aria-label="Customer link" value={url} onFocus={(event) => event.target.select()} />
              <div className="share-buttons">
                <Button
                  variant="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(url);
                      toast.success("Link copied");
                    } catch {
                      toast.error("Copy failed. Select the link and copy it yourself.");
                    }
                  }}
                >
                  <Copy />
                  Copy link
                </Button>
                <Button asChild variant="outline">
                  <a
                    href={whatsappLink(detail.document.customer.telephone, message)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => void log({ data: { ...scope, invoiceId: detail.invoice.id } }).then(refresh, () => undefined)}
                  >
                    <MessageCircle />
                    Send on WhatsApp
                  </a>
                </Button>
              </div>
            </div>
          )}
          <div className="share-email">
            <Button variant="outline" disabled>
              <Mail />
              Send by email
            </Button>
            <small>Email sending is switched off until a sender email domain has been verified for Vermaak.</small>
          </div>
        </>
      ) : (
        <p className="section-note">Sharing needs Books management permission.</p>
      )}
      {detail.links.length > 0 && (
        <ul className="share-links">
          {detail.links.map((link) => {
            const state = linkState(link);
            return (
              <li key={link.id}>
                <span>
                  <strong>{state === "active" ? `Active until ${when(link.expiresAt)}` : state === "revoked" ? "Switched off" : "Expired"}</strong>
                  <small>
                    Created {when(link.createdAt)} · opened {link.views} {link.views === 1 ? "time" : "times"}
                    {link.lastViewedAt ? ` · last ${when(link.lastViewedAt)}` : ""}
                  </small>
                </span>
                {state === "active" && canManage && (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => revoke({ data: { ...scope, linkId: link.id } }), "The link could not be switched off.")}>
                    <ShieldOff />
                    Switch off
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {detail.events.length > 0 && (
        <>
          <h3>Sent and viewed</h3>
          <ul className="share-events">
            {detail.events.map((event, index) => (
              <li key={index}>
                <span>
                  {event.who} {eventText[event.kind] ?? event.kind}
                </span>
                <time>{when(event.at)}</time>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
