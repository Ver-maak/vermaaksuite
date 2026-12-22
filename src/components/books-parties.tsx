import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Eye, LoaderCircle, Pencil, Plus, Upload, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { customerSchema, formatMoney, financialYearRange } from "@/lib/books";
import { saveCustomer } from "@/lib/books.functions";
import { archiveParty, listParties } from "@/lib/books-daily.functions";
import { partyListOptions, partyProfileOptions } from "@/lib/books-daily.queries";
import { partyStatementOptions } from "@/lib/books-finance.queries";
import type { PartyRow } from "@/lib/books-daily";
import { useFormErrors } from "@/hooks/use-form-errors";
import { useBooksToday } from "./books-zone";
import { CardTables, ExportButton, Pager, SearchBox, SelectBox } from "./books-list";
import { ImportDialog } from "./books-import";

type Kind = "customer" | "supplier";
type Scope = { organisationId: string; legalEntityId: string };
export type ListNav = { q: string; sort: string; page: number; filter: string; record: string };
const blank = { name: "", email: "", telephone: "", taxId: "", billingAddress: "" };

/** Add or edit a customer or supplier. Used on the lists and inside invoices and bills. */
export function PartyForm({
  organisationId,
  kind,
  party,
  onClose,
  onSaved,
}: {
  organisationId: string;
  kind: Kind;
  party?: { id: string; name: string; kind: string; email: string; telephone: string; tax_id: string; billing_address: string } | undefined;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const fe = useFormErrors();
  const save = useServerFn(saveCustomer);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(party ? { name: party.name, email: party.email, telephone: party.telephone, taxId: party.tax_id, billingAddress: party.billing_address } : blank);
  const word = kind === "customer" ? "customer" : "supplier";
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    const valid = fe.check(customerSchema, { organisationId, ...form, kind: party?.kind ?? kind, ...(party ? { id: party.id } : {}) });
    if (!valid) return;
    setBusy(true);
    try {
      const id = await save({ data: valid });
      toast.success(party ? "Changes saved" : `${form.name} added`);
      onSaved(String(id));
    } catch (cause) {
      fe.fail(cause, `Unable to save this ${word}`);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(value) => !value && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{party ? `Edit ${word}` : `Add a ${word}`}</DialogTitle>
        <DialogDescription>
          {kind === "customer" ? "Customers are people or businesses you invoice." : "Suppliers are people or businesses you buy from."}
        </DialogDescription>
        <form className="platform-form" onSubmit={submit} noValidate>
          <label>
            Name
            <Input autoFocus maxLength={160} {...fe.field("name")} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            {fe.error("name")}
          </label>
          <div className="books-form-grid">
            <label>
              Email
              <Input type="email" maxLength={254} {...fe.field("email")} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
              {fe.error("email")}
            </label>
            <label>
              Telephone
              <Input type="tel" maxLength={40} placeholder="0772 000000" {...fe.field("telephone")} value={form.telephone} onChange={(event) => setForm({ ...form, telephone: event.target.value })} />
              {fe.error("telephone")}
            </label>
          </div>
          <label>
            TIN (tax identification number)
            <Input maxLength={80} {...fe.field("taxId")} value={form.taxId} onChange={(event) => setForm({ ...form, taxId: event.target.value })} />
            {fe.error("taxId")}
          </label>
          <label>
            Address
            <textarea maxLength={500} rows={3} {...fe.field("billingAddress")} value={form.billingAddress} onChange={(event) => setForm({ ...form, billingAddress: event.target.value })} />
            {fe.error("billingAddress")}
          </label>
          {fe.summary}
          <div className="form-actions">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : null}
              {party ? "Save changes" : `Add ${word}`}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** One customer or supplier: what they owe or are owed, their documents and their statement. */
export function PartyProfile({
  scope,
  partyId,
  kind,
  currency,
  startMonth,
  canManage,
  onClose,
  onOpenDocument,
  onChanged,
}: {
  scope: Scope;
  partyId: string;
  kind: Kind;
  currency: string;
  startMonth: number;
  canManage: boolean;
  onClose: () => void;
  onOpenDocument: (id: string) => void;
  onChanged: () => Promise<unknown>;
}) {
  const today = useBooksToday();
  const profile = useQuery(partyProfileOptions(scope.organisationId, scope.legalEntityId, partyId));
  const [tab, setTab] = useState<"documents" | "statement">("documents");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const range = financialYearRange(today, startMonth);
  const statement = useQuery({ ...partyStatementOptions({ ...scope, partyId, kind, from: range.from, to: range.to }), enabled: tab === "statement" });
  const archive = useServerFn(archiveParty);
  const data = profile.data;
  const documents = data ? (kind === "customer" ? data.invoices : data.bills) : [];
  const balance = data ? (kind === "customer" ? data.receivable : data.payable) : 0;
  async function toggleArchive() {
    if (!data) return;
    setBusy(true);
    try {
      await archive({ data: { organisationId: scope.organisationId, id: partyId, archive: !data.party.archived_at } });
      await Promise.all([profile.refetch(), onChanged()]);
      toast.success(data.party.archived_at ? "Restored" : "Archived. Existing documents are kept.");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "This record could not be updated");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Dialog open onOpenChange={(value) => !value && onClose()}>
        <DialogContent className="invoice-dialog">
          <DialogTitle>{data?.party.name ?? (kind === "customer" ? "Customer" : "Supplier")}</DialogTitle>
          <DialogDescription>{kind === "customer" ? "Customer profile" : "Supplier profile"}</DialogDescription>
          {profile.isPending ? (
            <div className="empty-state" role="status">
              <LoaderCircle className="animate-spin" />
              <p>Loading profile…</p>
            </div>
          ) : profile.isError || !data ? (
            <div className="empty-state">
              <p role="alert">This profile could not be loaded.</p>
              <Button variant="outline" onClick={() => profile.refetch()}>
                Try again
              </Button>
            </div>
          ) : (
            <>
              <div className="profile-head">
                <div className="profile-balance">
                  <span>{kind === "customer" ? "Owes you" : "You owe"}</span>
                  <strong>{formatMoney(balance, currency)}</strong>
                  <small>
                    {kind === "customer" ? data.invoiceCount : data.billCount} {kind === "customer" ? "invoices" : "bills"}
                    {data.party.archived_at ? " · Archived" : ""}
                  </small>
                </div>
                <dl className="profile-contact">
                  <div>
                    <dt>Email</dt>
                    <dd>{data.party.email || "—"}</dd>
                  </div>
                  <div>
                    <dt>Telephone</dt>
                    <dd>{data.party.telephone || "—"}</dd>
                  </div>
                  <div>
                    <dt>TIN</dt>
                    <dd>{data.party.tax_id || "—"}</dd>
                  </div>
                  <div>
                    <dt>Address</dt>
                    <dd className="pre">{data.party.billing_address || "—"}</dd>
                  </div>
                </dl>
              </div>
              {canManage && (
                <div className="profile-actions">
                  <Button variant="outline" onClick={() => setEditing(true)}>
                    <Pencil />
                    Edit
                  </Button>
                  <Button variant="outline" disabled={busy} onClick={() => void toggleArchive()}>
                    {data.party.archived_at ? <ArchiveRestore /> : <Archive />}
                    {data.party.archived_at ? "Restore" : "Archive"}
                  </Button>
                </div>
              )}
              <div className="segment-group" role="tablist">
                <Button variant="ghost" role="tab" aria-selected={tab === "documents"} className={tab === "documents" ? "selected" : ""} onClick={() => setTab("documents")}>
                  {kind === "customer" ? "Invoices" : "Bills"}
                </Button>
                <Button variant="ghost" role="tab" aria-selected={tab === "statement"} className={tab === "statement" ? "selected" : ""} onClick={() => setTab("statement")}>
                  Statement
                </Button>
              </div>
              {tab === "documents" ? (
                <CardTables>
                  <div className="data-table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Number</th>
                          <th>Date</th>
                          <th>Due</th>
                          <th>Total</th>
                          <th>Still to pay</th>
                        </tr>
                      </thead>
                      <tbody>
                        {documents.map((item) => (
                          <tr key={item.id}>
                            <td>
                              <Button variant="link" onClick={() => onOpenDocument(item.id)}>
                                {item.number}
                              </Button>
                            </td>
                            <td>{item.date}</td>
                            <td>{item.due_date}</td>
                            <td>{formatMoney(item.total, currency)}</td>
                            <td>{item.status === "draft" ? "Draft" : item.status === "void" ? "Cancelled" : formatMoney(Math.max(0, item.total - item.amount_paid), currency)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!documents.length && (
                      <div className="empty-state">
                        <p>No {kind === "customer" ? "invoices" : "bills"} yet.</p>
                      </div>
                    )}
                  </div>
                  {documents.length === 20 && <p className="list-count">Showing the 20 most recent. Use the {kind === "customer" ? "Invoices" : "Bills"} list to see all.</p>}
                </CardTables>
              ) : statement.isPending ? (
                <div className="empty-state" role="status">
                  <LoaderCircle className="animate-spin" />
                  <p>Loading statement…</p>
                </div>
              ) : statement.isError ? (
                <div className="empty-state">
                  <p role="alert">The statement could not be loaded.</p>
                  <Button variant="outline" onClick={() => statement.refetch()}>
                    Try again
                  </Button>
                </div>
              ) : (
                <CardTables>
                  <p className="list-count">
                    {range.from} to {range.to} · Opening {formatMoney(statement.data.opening, currency)} · Closing {formatMoney(statement.data.closing, currency)}
                  </p>
                  <div className="data-table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Reference</th>
                          <th>Charged</th>
                          <th>Paid</th>
                          <th>Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {statement.data.rows.map((row) => (
                          <tr key={row.id}>
                            <td>{row.date}</td>
                            <td>{row.reference}</td>
                            <td>{(kind === "customer" ? row.debit : row.credit) ? formatMoney(kind === "customer" ? row.debit : row.credit, currency) : "—"}</td>
                            <td>{(kind === "customer" ? row.credit : row.debit) ? formatMoney(kind === "customer" ? row.credit : row.debit, currency) : "—"}</td>
                            <td>{formatMoney(row.balance, currency)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!statement.data.rows.length && (
                      <div className="empty-state">
                        <p>No finalised activity in this financial year.</p>
                      </div>
                    )}
                  </div>
                </CardTables>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
      {editing && data && (
        <PartyForm
          organisationId={scope.organisationId}
          kind={kind}
          party={data.party}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            void Promise.all([profile.refetch(), onChanged()]);
          }}
        />
      )}
    </>
  );
}

const sorts = [
  ["name", "Name A–Z"],
  ["balance", "Highest balance"],
  ["created", "Newest first"],
] as const;
/** Customers or suppliers: searched, sorted and paged in the database, with export and import. */
export function PartyList({
  scope,
  kind,
  currency,
  startMonth,
  canManage,
  nav,
  setNav,
  onOpenDocument,
  context,
}: {
  scope: Scope;
  kind: Kind;
  currency: string;
  startMonth: number;
  canManage: boolean;
  nav: ListNav;
  setNav: (changes: Partial<ListNav>) => void;
  onOpenDocument: (id: string) => void;
  context: React.ComponentProps<typeof ImportDialog>["context"];
}) {
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const queryClient = useQueryClient();
  const fetchAll = useServerFn(listParties);
  const sort = sorts.some(([key]) => key === nav.sort) ? nav.sort : "name";
  const query = { ...scope, kind, search: nav.q, archived: nav.filter === "archived", sort, desc: sort !== "name", page: nav.page, pageSize: 25 };
  const list = useQuery({ ...partyListOptions(query), placeholderData: keepPreviousData });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["organisation", scope.organisationId, "books", scope.legalEntityId] });
  const word = kind === "customer" ? "customer" : "supplier";
  const rows: PartyRow[] = list.data?.rows ?? [];
  async function exportAll() {
    const all: PartyRow[] = [];
    for (let page = 0; page < 200; page++) {
      const batch = await fetchAll({ data: { ...query, page, pageSize: 500 } });
      all.push(...batch.rows);
      if (all.length >= batch.total || !batch.rows.length) break;
    }
    return all.map((row) => ({ Name: row.name, Email: row.email, Telephone: row.telephone, TIN: row.tax_id, Address: row.billing_address, [kind === "customer" ? "Owes you" : "You owe"]: row.balance, [kind === "customer" ? "Invoices" : "Bills"]: row.documents }));
  }
  return (
    <>
      <div className="list-toolbar">
        <SearchBox label={`Search ${word}s`} value={nav.q} onChange={(q) => setNav({ q, page: 0 })} />
        <SelectBox label="Show" value={nav.filter === "archived" ? "archived" : "active"} options={[["active", "Active"], ["archived", "Archived"]]} onChange={(filter) => setNav({ filter: filter === "archived" ? "archived" : "", page: 0 })} />
        <SelectBox label="Sort by" value={sort} options={sorts} onChange={(value) => setNav({ sort: value === "name" ? "" : value, page: 0 })} />
        <div className="list-actions">
          <ExportButton filename={`${word}s.csv`} load={exportAll} />
          {canManage && (
            <>
              <Button variant="outline" onClick={() => setImporting(true)}>
                <Upload />
                Import
              </Button>
              <Button onClick={() => setAdding(true)}>
                <Plus />
                Add {word}
              </Button>
            </>
          )}
        </div>
      </div>
      {list.isPending ? (
        <div className="empty-state" role="status">
          <LoaderCircle className="animate-spin" />
          <p>Loading {word}s…</p>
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
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Contact</th>
                  <th>TIN</th>
                  <th>{kind === "customer" ? "Owes you" : "You owe"}</th>
                  <th>{kind === "customer" ? "Invoices" : "Bills"}</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Button variant="link" onClick={() => setNav({ record: row.id })}>
                        {row.name}
                      </Button>
                    </td>
                    <td>
                      {row.email || row.telephone || "—"}
                      {row.email && row.telephone && <small className="table-secondary">{row.telephone}</small>}
                    </td>
                    <td>{row.tax_id || "—"}</td>
                    <td>{formatMoney(row.balance, currency)}</td>
                    <td>{row.documents}</td>
                    <td>
                      <Button variant="ghost" size="icon" aria-label={`Open ${row.name}`} title="Open profile" onClick={() => setNav({ record: row.id })}>
                        <Eye />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <div className="empty-state">
                <Users />
                <h3>{nav.q ? `No ${word}s match “${nav.q}”` : nav.filter === "archived" ? `No archived ${word}s` : `No ${word}s yet`}</h3>
                <p>{nav.q ? "Try a different name, email or phone number." : canManage ? `Add your first ${word} or import a list.` : `Your ${word}s will appear here.`}</p>
              </div>
            )}
          </div>
          <Pager page={nav.page} pageSize={25} total={list.data.total} onPage={(page) => setNav({ page })} />
        </CardTables>
      )}
      {adding && (
        <PartyForm
          organisationId={scope.organisationId}
          kind={kind}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            void refresh();
          }}
        />
      )}
      {importing && <ImportDialog scope={scope} kind={kind === "customer" ? "customers" : "suppliers"} context={context} onClose={() => setImporting(false)} onDone={refresh} />}
      {nav.record && nav.record !== "new" && (
        <PartyProfile scope={scope} partyId={nav.record} kind={kind} currency={currency} startMonth={startMonth} canManage={canManage} onClose={() => setNav({ record: "" })} onOpenDocument={onOpenDocument} onChanged={refresh} />
      )}
    </>
  );
}
