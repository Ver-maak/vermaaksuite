import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CircleCheck, FileChartColumn, LoaderCircle, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/books";
import { listLedger } from "@/lib/books-daily.functions";
import { ledgerOptions } from "@/lib/books-daily.queries";
import type { ImportContext } from "@/lib/books-daily";
import { CardTables, ExportButton, Pager, SearchBox, Term } from "./books-list";
import { ImportDialog } from "./books-import";
import type { ListNav } from "./books-parties";

type Scope = { organisationId: string; legalEntityId: string };
const sources: Record<string, string> = { invoice: "Invoice", receipt: "Payment received", invoice_reversal: "Invoice cancelled", supplier_bill: "Supplier bill", supplier_payment: "Payment made", bank_transfer: "Transfer", bank_charge: "Bank charge", opening_balance: "Opening balance" };

/** Every finalised entry in the chosen dates, paged, searchable and exportable. */
export function Ledger({ scope, currency, accounts, from, to, setFrom, setTo, nav, setNav, onOpen }: { scope: Scope; currency: string; accounts: { id: string; code: string; name: string }[]; from: string; to: string; setFrom: (value: string) => void; setTo: (value: string) => void; nav: ListNav; setNav: (changes: Partial<ListNav>) => void; onOpen?: (lineId: string) => void }) {
  const accountId = accounts.some((account) => account.id === nav.filter) ? nav.filter : "";
  const query = { ...scope, from, to, search: nav.q, page: nav.page, pageSize: 50, ...(accountId ? { accountId } : {}) };
  const list = useQuery({ ...ledgerOptions(query), placeholderData: keepPreviousData });
  const fetchAll = useServerFn(listLedger);
  return (
    <>
      <div className="list-toolbar">
        <SearchBox label="Search the ledger" value={nav.q} onChange={(q) => setNav({ q, page: 0 })} />
        <label className="list-select">
          <span>Account</span>
          <select aria-label="Account" value={accountId} onChange={(event) => setNav({ filter: event.target.value, page: 0 })}>
            <option value="">All accounts</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.code} · {account.name}
              </option>
            ))}
          </select>
        </label>
        <label className="list-select">
          <span>From</span>
          <Input type="date" aria-label="Ledger from date" value={from} max={to} onChange={(event) => event.target.value && setFrom(event.target.value)} />
        </label>
        <label className="list-select">
          <span>To</span>
          <Input type="date" aria-label="Ledger to date" value={to} min={from} onChange={(event) => event.target.value && setTo(event.target.value)} />
        </label>
        <div className="list-actions">
          <ExportButton
            filename={`ledger-${from}-to-${to}.csv`}
            load={async () => {
              const all: Record<string, string | number>[] = [];
              for (let page = 0; true; page++) {
                const batch = await fetchAll({ data: { ...query, page, pageSize: 1000 } });
                all.push(...batch.rows.map((row) => ({ Date: row.entry_date, Reference: row.reference, Type: sources[row.source_type] ?? row.source_type, "Account code": row.account_code, Account: row.account_name, Note: row.memo || row.description, Debit: row.debit, Credit: row.credit })));
                if (all.length >= batch.total || !batch.rows.length) break;
              }
              return all;
            }}
          />
        </div>
      </div>
      {list.isPending ? (
        <div className="empty-state" role="status">
          <LoaderCircle className="animate-spin" />
          <p>Loading the ledger…</p>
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
          <p className="list-count">
            {list.data.total} lines · <Term name="Debit">Debits</Term> {formatMoney(list.data.debit, currency)} · <Term name="Credit">Credits</Term> {formatMoney(list.data.credit, currency)}
          </p>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Account</th>
                  <th>Note</th>
                  <th>Debit</th>
                  <th>Credit</th>
                </tr>
              </thead>
              <tbody>
                {list.data.rows.map((row) => (
                  <tr key={row.id}>
                    <td>{onOpen ? <Button variant="link" aria-label={`Open entry ${row.reference}`} onClick={() => onOpen(row.id)}>{row.entry_date}</Button> : row.entry_date}</td>
                    <td>{sources[row.source_type] ?? row.source_type}</td>
                    <td>
                      {row.account_code} · {row.account_name}
                    </td>
                    <td>{row.memo || row.description || "—"}</td>
                    <td>{row.debit ? formatMoney(row.debit, currency) : "—"}</td>
                    <td>{row.credit ? formatMoney(row.credit, currency) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.data.rows.length && (
              <div className="empty-state">
                <FileChartColumn />
                <h3>No entries in these dates</h3>
                <p>Finalised invoices, bills and payments appear here.</p>
              </div>
            )}
          </div>
          <Pager page={nav.page} pageSize={50} total={list.data.total} onPage={(page) => setNav({ page })} />
        </CardTables>
      )}
    </>
  );
}

/** Opening balances are imported once from a file whose debits and credits agree. */
export function OpeningBalances({ scope, currency, context, posted, canPost, onDone }: { scope: Scope; currency: string; context: ImportContext; posted: boolean; canPost: boolean; onDone: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="opening-card">
      {posted ? <CircleCheck /> : <Upload />}
      <h3>{posted ? "Opening balances have been posted" : "Bring in your opening balances"}</h3>
      <p>
        {posted
          ? "They appear in the ledger as one balanced entry. They can be posted only once for each legal entity."
          : "List what the business had on the day you started using Books: money in the bank and cash, equipment, loans and owner's capital. Total debits must equal total credits."}
      </p>
      <p className="section-note">Enter unpaid customer invoices and supplier bills as individual invoices and bills instead, so statements and ageing agree.</p>
      {!posted && canPost && (
        <Button onClick={() => setOpen(true)}>
          <Upload />
          Import opening balances
        </Button>
      )}
      {!posted && !canPost && <p className="section-note">Posting opening balances needs permission to post in Books.</p>}
      {open && <ImportDialog scope={scope} kind="opening" context={context} currency={currency} onClose={() => setOpen(false)} onDone={onDone} />}
    </section>
  );
}
