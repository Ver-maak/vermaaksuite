import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { LoaderCircle, Package, Pencil, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/books";
import { itemSchema, type ItemRow } from "@/lib/books-daily";
import { saveBooksItem } from "@/lib/books-daily.functions";
import { itemsOptions } from "@/lib/books-daily.queries";
import { useFormErrors } from "@/hooks/use-form-errors";
import { CardTables, ExportButton, Pager, SearchBox, SelectBox } from "./books-list";
import { ImportDialog } from "./books-import";
import type { ListNav } from "./books-parties";

type Account = { id: string; code: string; name: string; active: boolean; account_type: string; system_key: string | null };
type Tax = { id: string; code: string; name: string; rate: number; active: boolean };
const sorts = [["name", "Name A–Z"], ["price", "Highest price"]] as const;

/** Reusable products and services with a default price, income account and tax. */
export function ItemList({
  scope,
  currency,
  canManage,
  accounts,
  taxes,
  nav,
  setNav,
}: {
  scope: { organisationId: string; legalEntityId: string };
  currency: string;
  canManage: boolean;
  accounts: Account[];
  taxes: Tax[];
  nav: ListNav;
  setNav: (changes: Partial<ListNav>) => void;
}) {
  const list = useQuery(itemsOptions(scope.organisationId, scope.legalEntityId));
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<ItemRow | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["organisation", scope.organisationId, "books", scope.legalEntityId, "items"] });
  const text = nav.q.trim().toLowerCase();
  const archived = nav.filter === "archived";
  const sort = nav.sort === "price" ? "price" : "name";
  const matching = (list.data ?? [])
    .filter((item) => Boolean(item.archived_at) === archived && (!text || item.name.toLowerCase().includes(text) || item.description.toLowerCase().includes(text)))
    .sort((a, b) => (sort === "price" ? b.unit_price - a.unit_price : a.name.localeCompare(b.name)));
  const rows = matching.slice(nav.page * 25, nav.page * 25 + 25);
  const accountName = (id: string | null) => accounts.find((account) => account.id === id)?.name ?? "—";
  const taxName = (id: string | null) => taxes.find((tax) => tax.id === id)?.code ?? "No tax";
  return (
    <>
      <div className="list-toolbar">
        <SearchBox label="Search products and services" value={nav.q} onChange={(q) => setNav({ q, page: 0 })} />
        <SelectBox label="Show" value={archived ? "archived" : "active"} options={[["active", "Active"], ["archived", "Archived"]]} onChange={(filter) => setNav({ filter: filter === "archived" ? "archived" : "", page: 0 })} />
        <SelectBox label="Sort by" value={sort} options={sorts} onChange={(value) => setNav({ sort: value === "name" ? "" : value, page: 0 })} />
        <div className="list-actions">
          <ExportButton
            filename="products-and-services.csv"
            load={async () => matching.map((item) => ({ Name: item.name, Description: item.description, Type: item.kind, Price: item.unit_price, "Income account": accountName(item.income_account_id), Tax: taxName(item.tax_rate_id) }))}
          />
          {canManage && (
            <>
              <Button variant="outline" onClick={() => setImporting(true)}>
                <Upload />
                Import
              </Button>
              <Button onClick={() => setEditing("new")}>
                <Plus />
                Add product or service
              </Button>
            </>
          )}
        </div>
      </div>
      {list.isPending ? (
        <div className="empty-state" role="status">
          <LoaderCircle className="animate-spin" />
          <p>Loading products and services…</p>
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
                  <th>Type</th>
                  <th>Price</th>
                  <th>Income account</th>
                  <th>Tax</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <tr key={item.id}>
                    <td>
                      {item.name}
                      {item.description && <small className="table-secondary">{item.description}</small>}
                    </td>
                    <td>{item.kind === "product" ? "Product" : "Service"}</td>
                    <td>{formatMoney(item.unit_price, currency)}</td>
                    <td>{accountName(item.income_account_id)}</td>
                    <td>{taxName(item.tax_rate_id)}</td>
                    <td>
                      {canManage && (
                        <Button variant="ghost" size="icon" aria-label={`Edit ${item.name}`} title="Edit" onClick={() => setEditing(item)}>
                          <Pencil />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <div className="empty-state">
                <Package />
                <h3>{text ? `Nothing matches “${nav.q}”` : archived ? "Nothing archived" : "No products or services yet"}</h3>
                <p>{text ? "Try a different word." : "Save what you sell once, then pick it on any invoice."}</p>
              </div>
            )}
          </div>
          <Pager page={nav.page} pageSize={25} total={matching.length} onPage={(page) => setNav({ page })} />
        </CardTables>
      )}
      {editing && (
        <ItemForm
          scope={scope}
          item={editing === "new" ? undefined : editing}
          accounts={accounts}
          taxes={taxes}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void refresh();
          }}
        />
      )}
      {importing && <ImportDialog scope={scope} kind="items" context={{ accounts, taxes }} onClose={() => setImporting(false)} onDone={refresh} />}
    </>
  );
}
function ItemForm({ scope, item, accounts, taxes, onClose, onSaved }: { scope: { organisationId: string; legalEntityId: string }; item: ItemRow | undefined; accounts: Account[]; taxes: Tax[]; onClose: () => void; onSaved: () => void }) {
  const fe = useFormErrors();
  const save = useServerFn(saveBooksItem);
  const [busy, setBusy] = useState(false);
  const income = accounts.filter((account) => account.active && ["revenue", "other_income"].includes(account.account_type));
  const [form, setForm] = useState({
    name: item?.name ?? "",
    description: item?.description ?? "",
    kind: item?.kind === "product" ? "product" : "service",
    unitPrice: item?.unit_price ?? 0,
    incomeAccountId: item?.income_account_id ?? income[0]?.id ?? "",
    taxRateId: item?.tax_rate_id ?? "",
    archived: Boolean(item?.archived_at),
  });
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const valid = fe.check(itemSchema, { ...scope, ...form, ...(item ? { id: item.id } : {}) });
    if (!valid) return;
    setBusy(true);
    try {
      await save({ data: valid });
      toast.success(item ? "Changes saved" : `${form.name} added`);
      onSaved();
    } catch (cause) {
      fe.fail(cause, "Unable to save this product or service");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(value) => !value && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{item ? "Edit product or service" : "Add a product or service"}</DialogTitle>
        <DialogDescription>Picking it on an invoice fills in the description, price, account and tax. You can still change them on the invoice.</DialogDescription>
        <form className="platform-form" onSubmit={submit} noValidate>
          <label>
            Name
            <Input autoFocus maxLength={160} {...fe.field("name")} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            {fe.error("name")}
          </label>
          <label>
            Description shown on invoices
            <Input maxLength={300} {...fe.field("description")} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
            {fe.error("description")}
          </label>
          <div className="books-form-grid">
            <label>
              Type
              <select aria-label="Type" value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}>
                <option value="service">Service</option>
                <option value="product">Product</option>
              </select>
            </label>
            <label>
              Default price
              <Input type="number" min="0" step="0.01" inputMode="decimal" {...fe.field("unitPrice")} value={form.unitPrice} onChange={(event) => setForm({ ...form, unitPrice: Number(event.target.value) })} />
              {fe.error("unitPrice")}
            </label>
            <label>
              Income account
              <select aria-label="Income account" {...fe.field("incomeAccountId")} value={form.incomeAccountId} onChange={(event) => setForm({ ...form, incomeAccountId: event.target.value })}>
                <option value="">Choose on the invoice</option>
                {income.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.code} · {account.name}
                  </option>
                ))}
              </select>
              {fe.error("incomeAccountId")}
            </label>
            <label>
              Tax
              <select aria-label="Default tax" value={form.taxRateId} onChange={(event) => setForm({ ...form, taxRateId: event.target.value })}>
                <option value="">No tax</option>
                {taxes.filter((tax) => tax.active).map((tax) => (
                  <option key={tax.id} value={tax.id}>
                    {tax.code} · {tax.rate}%
                  </option>
                ))}
              </select>
            </label>
          </div>
          {item && (
            <label className="settings-checkbox">
              <input type="checkbox" checked={form.archived} onChange={(event) => setForm({ ...form, archived: event.target.checked })} />
              <span>Archived (hidden when creating invoices)</span>
            </label>
          )}
          {fe.summary}
          <div className="form-actions">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : null}
              {item ? "Save changes" : "Add"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
