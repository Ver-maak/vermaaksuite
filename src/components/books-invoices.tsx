import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LoaderCircle, Plus, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/books";
import { invoiceStateLabels, invoiceStates, type InvoiceListRow } from "@/lib/books-daily";
import { listInvoices } from "@/lib/books-daily.functions";
import { invoiceListOptions } from "@/lib/books-daily.queries";
import { CardTables, ExportButton, Pager, SearchBox, SelectBox } from "./books-list";
import type { ListNav } from "./books-parties";

const sorts = [["date", "Newest first"], ["due", "Due date"], ["total", "Highest amount"], ["customer", "Customer A–Z"], ["number", "Invoice number"]] as const;
const stateOptions = invoiceStates.map((state) => [state, invoiceStateLabels[state] ?? state] as const);
const stateClass = (state: string) => (state === "overdue" ? "books-status overdue" : state === "paid" ? "status-tag" : "neutral-tag");
const stateText = (state: string) => (state === "unpaid" ? "Sent" : (invoiceStateLabels[state] ?? state));

/** Invoices searched, filtered, sorted and paged in the database, so older ones are never left out. */
export function InvoiceList({
  scope,
  currency,
  canManage,
  nav,
  setNav,
  onOpen,
  compact,
}: {
  scope: { organisationId: string; legalEntityId: string };
  currency: string;
  canManage: boolean;
  nav: ListNav;
  setNav: (changes: Partial<ListNav>) => void;
  onOpen: (id: string) => void;
  compact?: boolean;
}) {
  const status = compact ? "outstanding" : (invoiceStates.find((state) => state === nav.filter) ?? "all");
  const sort = compact ? "due" : (sorts.find(([key]) => key === nav.sort)?.[0] ?? "date");
  const desc = !(sort === "customer" || sort === "due");
  const pageSize = compact ? 6 : 25;
  const query = { ...scope, search: compact ? "" : nav.q, status, sort, desc, page: compact ? 0 : nav.page, pageSize };
  const list = useQuery({ ...invoiceListOptions(query), placeholderData: keepPreviousData });
  const fetchAll = useServerFn(listInvoices);
  async function exportAll() {
    const all: InvoiceListRow[] = [];
    for (let page = 0; page < 400; page++) {
      const batch = await fetchAll({ data: { ...query, page, pageSize: 500 } });
      all.push(...batch.rows);
      if (all.length >= batch.total || !batch.rows.length) break;
    }
    return all.map((row) => ({ Invoice: row.invoice_number ?? "Draft", Customer: row.customer_name, "Invoice date": row.issue_date, "Due date": row.due_date, Status: stateText(row.state), Total: row.total, Paid: row.amount_paid, "Still to pay": row.status === "issued" ? Math.max(0, row.total - row.amount_paid) : 0, Currency: row.currency }));
  }
  return (
    <>
      {!compact && (
        <div className="list-toolbar">
          <SearchBox label="Search invoices" value={nav.q} onChange={(q) => setNav({ q, page: 0 })} />
          <SelectBox label="Show" value={status} options={stateOptions} onChange={(value) => setNav({ filter: value === "all" ? "" : value, page: 0 })} />
          <SelectBox label="Sort by" value={sort} options={sorts} onChange={(value) => setNav({ sort: value === "date" ? "" : value, page: 0 })} />
          <div className="list-actions">
            <ExportButton filename="invoices.csv" load={exportAll} />
            {canManage && (
              <Button onClick={() => onOpen("new")}>
                <Plus />
                New invoice
              </Button>
            )}
          </div>
        </div>
      )}
      {list.isPending ? (
        <div className="empty-state" role="status">
          <LoaderCircle className="animate-spin" />
          <p>Loading invoices…</p>
        </div>
      ) : list.isError ? (
        <div className="empty-state">
          <p role="alert">{list.error.message}</p>
          <Button variant="outline" onClick={() => list.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <CardTables>
          {!compact && list.data.total > 0 && (
            <p className="list-count">
              {list.data.total} {list.data.total === 1 ? "invoice" : "invoices"} · {formatMoney(list.data.outstanding, currency)} still to be paid
            </p>
          )}
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Due</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th>Still to pay</th>
                </tr>
              </thead>
              <tbody>
                {list.data.rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Button variant="link" onClick={() => onOpen(row.id)}>
                        {row.invoice_number ?? "Draft invoice"}
                      </Button>
                    </td>
                    <td>{row.customer_name}</td>
                    <td>{row.issue_date}</td>
                    <td>{row.due_date}</td>
                    <td>
                      <span className={stateClass(row.state)}>{stateText(row.state)}</span>
                    </td>
                    <td>{formatMoney(row.total, row.currency)}</td>
                    <td>{row.status === "issued" ? formatMoney(Math.max(0, row.total - row.amount_paid), row.currency) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.data.rows.length && (
              <div className="empty-state">
                <ReceiptText />
                <h3>{compact ? "No invoices are waiting for payment" : nav.q || status !== "all" ? "No invoices match" : "No invoices yet"}</h3>
                <p>{compact ? "Invoices you have sent and not been paid for appear here." : nav.q || status !== "all" ? "Try a different search or filter." : "Create your first invoice to get paid."}</p>
              </div>
            )}
          </div>
          {!compact && <Pager page={nav.page} pageSize={pageSize} total={list.data.total} onPage={(page) => setNav({ page })} />}
        </CardTables>
      )}
    </>
  );
}
