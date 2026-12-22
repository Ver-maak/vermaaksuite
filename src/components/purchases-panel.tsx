import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Plus,
  ReceiptText,
  ClipboardCheck,
  Users,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  Eye,
  Check,
  FilePlus,
} from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { SupplierBillEditor, type BooksData, type FinanceExecute } from "./supplier-bill-editor";
import { saveCustomer } from "@/lib/books.functions";
import { getSupplierBillDetail } from "@/lib/books-finance.functions";
import { customerSchema, formatMoney } from "@/lib/books";
import { useFormErrors } from "@/hooks/use-form-errors";
import { PostingConfirm } from "./posting-confirm";
import type { BillDetail, FinanceWorkspace, PurchasePayload } from "@/lib/books-finance";
export function PurchasesPanel({
  organisationId,
  legalEntityId,
  currency,
  base,
  finance,
  execute,
  busy,
  offset,
  setOffset,
  refresh,
}: {
  organisationId: string;
  legalEntityId: string;
  currency: string;
  base: BooksData;
  finance: FinanceWorkspace;
  execute: FinanceExecute;
  busy: boolean;
  offset: number;
  setOffset: (v: number) => void;
  refresh: () => Promise<unknown>;
}) {
  const [view, setView] = useState("bills");
  const [editor, setEditor] = useState<{
    detail: BillDetail | null;
    orderPayload?: PurchasePayload;
    orderId?: string;
    isOrder?: boolean;
  } | null>(null);
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [supplier, setSupplier] = useState({
    name: "",
    email: "",
    telephone: "",
    taxId: "",
    billingAddress: "",
  });
  const [error, setError] = useState("");
  const fe = useFormErrors();
  const [approving, setApproving] = useState<FinanceWorkspace["orders"][number] | null>(null);
  const [loading, setLoading] = useState(false);
  const fetchDetail = useServerFn(getSupplierBillDetail);
  const addSupplier = useServerFn(saveCustomer);
  const suppliers = base.customers.filter((p) => ["supplier", "both"].includes(p.kind));
  async function openBill(id: string) {
    setLoading(true);
    setError("");
    try {
      const detail = await fetchDetail({ data: { organisationId, legalEntityId, id } });
      setEditor({ detail });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to open bill");
    } finally {
      setLoading(false);
    }
  }
  async function saveSupplier(event: React.FormEvent) {
    event.preventDefault();
    const valid = fe.check(customerSchema, { organisationId, ...supplier, kind: "supplier" });
    if (!valid) return;
    setLoading(true);
    try {
      await addSupplier({ data: valid });
      await refresh();
      setSupplierOpen(false);
      setSupplier({ name: "", email: "", telephone: "", taxId: "", billingAddress: "" });
    } catch (cause) {
      fe.fail(cause, "Unable to save supplier");
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <div className="finance-toolbar">
        <div className="finance-segments">
          {[
            { id: "bills", label: "Bills", icon: ReceiptText },
            { id: "orders", label: "Purchase orders", icon: ClipboardCheck },
            { id: "suppliers", label: "Suppliers", icon: Users },
            { id: "vouchers", label: "Payment vouchers", icon: CreditCard },
          ].map((item) => (
            <Button
              key={item.id}
              variant={view === item.id ? "secondary" : "ghost"}
              onClick={() => setView(item.id)}
            >
              <item.icon />
              {item.label}
            </Button>
          ))}
        </div>
        {base.canManage && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setSupplierOpen(true)}>
              <Users />
              Add supplier
            </Button>
            <Button onClick={() => setEditor({ detail: null, isOrder: view === "orders" })}>
              <Plus />
              {view === "orders" ? "New order" : "New bill"}
            </Button>
          </div>
        )}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {view === "bills" && (
        <>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Bill</th>
                  <th>Supplier</th>
                  <th>Due</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th>Outstanding</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {finance.bills.map((b) => (
                  <tr key={b.id}>
                    <td>
                      {b.bill_number}
                      <small className="table-secondary">{b.supplier_reference}</small>
                    </td>
                    <td>{base.customers.find((p) => p.id === b.supplier_id)?.name}</td>
                    <td>{b.due_date}</td>
                    <td>
                      <span className="neutral-tag">
                        {b.status === "draft"
                          ? "Draft"
                          : b.amount_paid >= b.total
                            ? "Paid"
                            : b.amount_paid > 0
                              ? "Partially paid"
                              : "Posted"}
                      </span>
                    </td>
                    <td>{formatMoney(b.total, currency)}</td>
                    <td>
                      {b.status === "posted" ? formatMoney(b.total - b.amount_paid, currency) : "—"}
                    </td>
                    <td>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Open bill"
                        aria-label={`Open ${b.bill_number}`}
                        disabled={loading}
                        onClick={() => void openBill(b.id)}
                      >
                        <Eye />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!finance.bills.length && (
              <div className="empty-state">
                <ReceiptText />
                <h3>No supplier bills</h3>
              </div>
            )}
          </div>
          <div className="finance-toolbar mt-3">
            <span className="text-sm text-muted-foreground">
              {finance.billCount
                ? `${offset + 1}–${Math.min(offset + 50, finance.billCount)} of ${finance.billCount}`
                : "0 bills"}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous bills page"
                title="Previous page"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - 50))}
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="Next bills page"
                title="Next page"
                disabled={offset + 50 >= finance.billCount}
                onClick={() => setOffset(offset + 50)}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
        </>
      )}
      {view === "orders" && (
        <>
          <p className="text-xs text-muted-foreground mb-3">
            Latest 100 purchase orders · commitments, not posted expenditure
          </p>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Supplier</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {finance.orders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      {o.order_number}
                      <small className="table-secondary">
                        {o.payload.lines.map((l) => l.description).join(" · ")}
                      </small>
                    </td>
                    <td>{base.customers.find((p) => p.id === o.supplier_id)?.name}</td>
                    <td>{o.order_date}</td>
                    <td>{o.status}</td>
                    <td>{formatMoney(o.total, currency)}</td>
                    <td>
                      <div className="flex gap-2">
                        {o.status === "draft" && base.canPost && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => setApproving(o)}
                          >
                            <Check />
                            Approve
                          </Button>
                        )}
                        {o.status === "approved" && base.canManage && (
                          <Button
                            size="sm"
                            onClick={() =>
                              setEditor({ detail: null, orderPayload: o.payload, orderId: o.id })
                            }
                          >
                            <FilePlus />
                            Create bill
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!finance.orders.length && (
              <div className="empty-state">
                <ClipboardCheck />
                <h3>No purchase orders</h3>
              </div>
            )}
          </div>
        </>
      )}
      {view === "suppliers" && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Email</th>
                <th>Telephone</th>
                <th>Tax ID</th>
                <th>Billing address</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{p.email || "—"}</td>
                  <td>{p.telephone || "—"}</td>
                  <td>{p.tax_id || "—"}</td>
                  <td>{p.billing_address || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!suppliers.length && (
            <div className="empty-state">
              <Users />
              <h3>No suppliers</h3>
            </div>
          )}
        </div>
      )}
      {view === "vouchers" && (
        <>
          <p className="text-xs text-muted-foreground mb-3">Latest 100 payment vouchers</p>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Voucher</th>
                  <th>Supplier</th>
                  <th>Date</th>
                  <th>Pay from</th>
                  <th>Reference</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {finance.payments.map((p) => (
                  <tr key={p.id}>
                    <td>{p.voucher_number}</td>
                    <td>{base.customers.find((s) => s.id === p.supplier_id)?.name}</td>
                    <td>{p.payment_date}</td>
                    <td>{base.accounts.find((a) => a.id === p.account_id)?.name}</td>
                    <td>{p.reference || "—"}</td>
                    <td>{formatMoney(p.amount, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!finance.payments.length && (
              <div className="empty-state">
                <CreditCard />
                <h3>No supplier payments</h3>
              </div>
            )}
          </div>
        </>
      )}
      {editor && (
        <SupplierBillEditor
          {...editor}
          organisationId={organisationId}
          legalEntityId={legalEntityId}
          currency={currency}
          data={base}
          execute={execute}
          busy={busy}
          onClose={() => setEditor(null)}
        />
      )}
      <PostingConfirm
        open={approving !== null}
        title="Approve this purchase order?"
        description="An approved order can be turned into a supplier bill. Approval cannot be withdrawn."
        rows={
          approving
            ? [
                { label: "Order date", value: approving.order_date },
                {
                  label: "Supplier",
                  value: base.customers.find((p) => p.id === approving.supplier_id)?.name ?? "—",
                },
                { label: "Total", value: formatMoney(approving.total, currency) },
              ]
            : []
        }
        confirmLabel="Approve order"
        busy={busy}
        onConfirm={() => {
          if (!approving) return;
          void execute({ organisationId, legalEntityId, action: "approveOrder", id: approving.id })
            .catch(() => {})
            .finally(() => setApproving(null));
        }}
        onCancel={() => setApproving(null)}
      />
      <Dialog
        open={supplierOpen}
        onOpenChange={(value) => {
          fe.clear();
          setSupplierOpen(value);
        }}
      >
        <DialogContent>
          <DialogTitle>Add supplier</DialogTitle>
          <DialogDescription>Shared business directory</DialogDescription>
          <form onSubmit={saveSupplier} className="space-y-4" noValidate>
            {[
              { key: "name", label: "Supplier name" },
              { key: "email", label: "Email" },
              { key: "telephone", label: "Telephone" },
              { key: "taxId", label: "Tax ID" },
              { key: "billingAddress", label: "Billing address" },
            ].map((field) => (
              <label className="block text-sm" key={field.key}>
                {field.label}
                <Input
                  aria-label={field.label}
                  {...fe.field(field.key)}
                  value={supplier[field.key as keyof typeof supplier]}
                  type={field.key === "email" ? "email" : "text"}
                  required={field.key === "name"}
                  onChange={(e) => setSupplier((v) => ({ ...v, [field.key]: e.target.value }))}
                />
                {fe.error(field.key)}
              </label>
            ))}
            {fe.summary}
            <Button disabled={loading} type="submit">
              <Plus />
              Save supplier
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
