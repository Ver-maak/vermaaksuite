import { useState } from "react";
import { Plus, Trash2, Send, CreditCard, Save } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { addDays, dateToday, formatMoney } from "@/lib/books";
import {
  purchasePayloadSchema,
  purchaseTotals,
  type BillDetail,
  type PurchasePayload,
  type PurchaseLine,
  type FinanceAction,
} from "@/lib/books-finance";
import type { getBooks } from "@/lib/books.functions";
export type BooksData = Awaited<ReturnType<typeof getBooks>>;
export type FinanceExecute = (action: FinanceAction) => Promise<{ id: string | null }>;
export function SupplierBillEditor({
  organisationId,
  legalEntityId,
  currency,
  data,
  detail,
  orderPayload,
  orderId,
  isOrder = false,
  execute,
  busy,
  onClose,
}: {
  organisationId: string;
  legalEntityId: string;
  currency: string;
  data: BooksData;
  detail: BillDetail | null;
  orderPayload?: PurchasePayload;
  orderId?: string;
  isOrder?: boolean;
  execute: FinanceExecute;
  busy: boolean;
  onClose: () => void;
}) {
  const bill = detail?.bill;
  const expenseAccounts = data.accounts.filter(
    (a) =>
      a.active &&
      !a.system_key &&
      !a.cash_equivalent &&
      ["asset", "cost_of_sales", "operating_expense", "other_expense"].includes(a.account_type),
  );
  const moneyAccounts = data.accounts.filter(
    (a) =>
      a.active &&
      (a.cash_equivalent || ["bank", "cash", "mobile_money"].includes(a.system_key ?? "")),
  );
  const emptyLine = (): PurchaseLine => ({
    description: "",
    accountId: expenseAccounts[0]?.id ?? "",
    quantity: 1,
    unitPrice: 0,
    discountRate: 0,
    taxRateId: "",
  });
  const [payload, setPayload] = useState<PurchasePayload>(() =>
    orderPayload
      ? { ...orderPayload, purchaseOrderId: orderId ?? "" }
      : {
          supplierId:
            bill?.supplier_id ??
            data.customers.find((p) => ["supplier", "both"].includes(p.kind))?.id ??
            "",
          issueDate: bill?.issue_date ?? dateToday(),
          dueDate: bill?.due_date ?? addDays(dateToday(), 30),
          reference: bill?.supplier_reference ?? "",
          notes: bill?.notes ?? "",
          taxMode: bill?.tax_mode ?? "exclusive",
          purchaseOrderId: bill?.purchase_order_id ?? "",
          lines: detail?.lines.map((l) => ({
            description: l.description,
            accountId: l.account_id,
            quantity: l.quantity,
            unitPrice: l.unit_price,
            discountRate: l.discount_rate,
            taxRateId: l.tax_rate_id ?? "",
          })) ?? [emptyLine()],
        },
  );
  const [error, setError] = useState("");
  const [payOpen, setPayOpen] = useState(false);
  const [payment, setPayment] = useState(() => ({
    amount: bill ? bill.total - bill.amount_paid : 0,
    paymentDate: dateToday(),
    accountId: moneyAccounts[0]?.id ?? "",
    reference: "",
    idempotencyKey: crypto.randomUUID(),
  }));
  const posted = bill?.status === "posted";
  const taxes = data.taxes.filter(
    (t) =>
      t.active &&
      t.effective_from <= payload.issueDate &&
      (!t.effective_to || t.effective_to >= payload.issueDate) &&
      (data.settings?.tax_registered || t.rate === 0),
  );
  const totals = purchaseTotals(payload.lines, data.taxes, payload.taxMode);
  const updateLine = (index: number, patch: Partial<PurchaseLine>) =>
    setPayload((v) => ({
      ...v,
      lines: v.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    }));
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const valid = purchasePayloadSchema.parse(payload);
      await execute(
        isOrder
          ? { organisationId, legalEntityId, action: "saveOrder", payload: valid }
          : {
              organisationId,
              legalEntityId,
              action: "saveBill",
              id: bill?.id ?? null,
              payload: valid,
            },
      );
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save purchase");
    }
  }
  async function post() {
    if (!bill) return;
    try {
      await execute({ organisationId, legalEntityId, action: "postBill", id: bill.id });
      onClose();
    } catch {
      /* Shared action error stays visible. */
    }
  }
  async function pay(event: React.FormEvent) {
    event.preventDefault();
    if (!bill) return;
    setError("");
    try {
      await execute({
        organisationId,
        legalEntityId,
        action: "payBill",
        id: bill.id,
        payload: payment,
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to record payment");
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogTitle>
          {isOrder ? "New purchase order" : (bill?.bill_number ?? "New supplier bill")}
        </DialogTitle>
        <DialogDescription>
          {posted
            ? `Posted · ${bill.currency} · ${bill.issue_date}`
            : isOrder
              ? "Purchase order draft"
              : "Supplier bill draft"}
        </DialogDescription>
        {posted ? (
          <>
            <dl className="settings-list">
              <div>
                <dt>Supplier</dt>
                <dd>{data.customers.find((p) => p.id === bill.supplier_id)?.name}</dd>
              </div>
              <div>
                <dt>Supplier reference</dt>
                <dd>{bill.supplier_reference || "—"}</dd>
              </div>
              <div>
                <dt>Due date</dt>
                <dd>{bill.due_date}</dd>
              </div>
            </dl>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>Account</th>
                    <th>Net</th>
                    <th>Tax</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {detail?.lines.map((line, i) => (
                    <tr key={i}>
                      <td>{line.description}</td>
                      <td>{data.accounts.find((a) => a.id === line.account_id)?.name}</td>
                      <td>{formatMoney(line.net_amount, currency)}</td>
                      <td>{formatMoney(line.tax_amount, currency)}</td>
                      <td>{formatMoney(line.line_total, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="finance-summary">
              <span>
                Total<strong>{formatMoney(bill.total, currency)}</strong>
              </span>
              <span>
                Paid<strong>{formatMoney(bill.amount_paid, currency)}</strong>
              </span>
              <span>
                Outstanding<strong>{formatMoney(bill.total - bill.amount_paid, currency)}</strong>
              </span>
            </div>
            {bill.notes && <p className="text-sm">{bill.notes}</p>}
            {detail?.payments.length ? (
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Voucher</th>
                      <th>Date</th>
                      <th>Reference</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.payments.map((p) => (
                      <tr key={p.id}>
                        <td>{p.voucher_number}</td>
                        <td>{p.payment_date}</td>
                        <td>{p.reference || "—"}</td>
                        <td>{formatMoney(p.amount, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {data.canPost && bill.total > bill.amount_paid && (
              <Button onClick={() => setPayOpen(true)} disabled={busy}>
                <CreditCard />
                Record supplier payment
              </Button>
            )}
            {payOpen && (
              <form onSubmit={pay} className="finance-form-grid">
                <label>
                  Amount
                  <Input
                    aria-label="Supplier payment amount"
                    type="number"
                    min="0.01"
                    max={bill.total - bill.amount_paid}
                    step="0.01"
                    value={payment.amount}
                    onChange={(e) => setPayment((v) => ({ ...v, amount: Number(e.target.value) }))}
                    required
                  />
                </label>
                <label>
                  Payment date
                  <Input
                    aria-label="Supplier payment date"
                    type="date"
                    min={bill.issue_date}
                    value={payment.paymentDate}
                    onChange={(e) => setPayment((v) => ({ ...v, paymentDate: e.target.value }))}
                    required
                  />
                </label>
                <label>
                  Pay from
                  <select
                    aria-label="Supplier payment account"
                    value={payment.accountId}
                    onChange={(e) => setPayment((v) => ({ ...v, accountId: e.target.value }))}
                    required
                  >
                    {moneyAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} · {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Reference
                  <Input
                    value={payment.reference}
                    onChange={(e) => setPayment((v) => ({ ...v, reference: e.target.value }))}
                    maxLength={120}
                  />
                </label>
                <Button type="submit" disabled={busy}>
                  <CreditCard />
                  Confirm payment
                </Button>
              </form>
            )}
          </>
        ) : (
          <form onSubmit={save}>
            <div className="finance-form-grid">
              <label>
                Supplier
                <select
                  aria-label="Purchase supplier"
                  value={payload.supplierId}
                  onChange={(e) => setPayload((v) => ({ ...v, supplierId: e.target.value }))}
                  required
                >
                  <option value="">Select supplier</option>
                  {data.customers
                    .filter((p) => ["supplier", "both"].includes(p.kind))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Supplier reference
                <Input
                  aria-label="Purchase reference"
                  value={payload.reference}
                  onChange={(e) => setPayload((v) => ({ ...v, reference: e.target.value }))}
                  maxLength={120}
                />
              </label>
              <label>
                {isOrder ? "Order date" : "Bill date"}
                <Input
                  aria-label="Purchase date"
                  type="date"
                  value={payload.issueDate}
                  onChange={(e) => setPayload((v) => ({ ...v, issueDate: e.target.value }))}
                  required
                />
              </label>
              <label>
                Due date
                <Input
                  aria-label="Purchase due date"
                  type="date"
                  value={payload.dueDate}
                  min={payload.issueDate}
                  onChange={(e) => setPayload((v) => ({ ...v, dueDate: e.target.value }))}
                  required
                />
              </label>
              <label>
                Tax mode
                <select
                  aria-label="Purchase tax mode"
                  value={payload.taxMode}
                  onChange={(e) =>
                    setPayload((v) => ({
                      ...v,
                      taxMode: e.target.value === "inclusive" ? "inclusive" : "exclusive",
                    }))
                  }
                >
                  <option value="exclusive">Tax exclusive</option>
                  <option value="inclusive">Tax inclusive</option>
                </select>
              </label>
            </div>
            <div className="space-y-4 my-5">
              {payload.lines.map((line, index) => (
                <fieldset key={index} className="purchase-line">
                  <legend>Line {index + 1}</legend>
                  <div className="finance-form-grid">
                    <label className="sm:col-span-2">
                      Description
                      <Input
                        aria-label={`Purchase line ${index + 1} description`}
                        value={line.description}
                        onChange={(e) => updateLine(index, { description: e.target.value })}
                        maxLength={300}
                        required
                      />
                    </label>
                    <label>
                      Expense / asset account
                      <select
                        aria-label={`Purchase line ${index + 1} account`}
                        value={line.accountId}
                        onChange={(e) => updateLine(index, { accountId: e.target.value })}
                        required
                      >
                        <option value="">Select account</option>
                        {expenseAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.code} · {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Quantity
                      <Input
                        aria-label={`Purchase line ${index + 1} quantity`}
                        type="number"
                        min="0.000001"
                        step="any"
                        value={line.quantity}
                        onChange={(e) => updateLine(index, { quantity: Number(e.target.value) })}
                        required
                      />
                    </label>
                    <label>
                      Unit price
                      <Input
                        aria-label={`Purchase line ${index + 1} price`}
                        type="number"
                        min="0"
                        step="any"
                        value={line.unitPrice}
                        onChange={(e) => updateLine(index, { unitPrice: Number(e.target.value) })}
                        required
                      />
                    </label>
                    <label>
                      Discount %
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="any"
                        value={line.discountRate}
                        onChange={(e) =>
                          updateLine(index, { discountRate: Number(e.target.value) })
                        }
                      />
                    </label>
                    <label>
                      Tax
                      <select
                        aria-label={`Purchase line ${index + 1} tax`}
                        value={line.taxRateId}
                        onChange={(e) => updateLine(index, { taxRateId: e.target.value })}
                      >
                        <option value="">No VAT</option>
                        {taxes.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.code} · {t.rate}%
                          </option>
                        ))}
                      </select>
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Remove line"
                      aria-label={`Remove purchase line ${index + 1}`}
                      disabled={payload.lines.length === 1}
                      onClick={() =>
                        setPayload((v) => ({ ...v, lines: v.lines.filter((_, i) => i !== index) }))
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </fieldset>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={payload.lines.length >= 100}
              onClick={() => setPayload((v) => ({ ...v, lines: [...v.lines, emptyLine()] }))}
            >
              <Plus />
              Add line
            </Button>
            <div className="finance-summary">
              <span>
                Net<strong>{formatMoney(totals.net, currency)}</strong>
              </span>
              <span>
                VAT<strong>{formatMoney(totals.tax, currency)}</strong>
              </span>
              <span>
                Total<strong>{formatMoney(totals.total, currency)}</strong>
              </span>
            </div>
            <label className="block text-sm mb-4">
              Notes
              <textarea
                className="w-full"
                value={payload.notes}
                onChange={(e) => setPayload((v) => ({ ...v, notes: e.target.value }))}
                maxLength={2000}
                rows={2}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy || !data.canManage}>
                <Save />
                Save draft
              </Button>
              {bill && data.canPost && (
                <Button type="button" variant="secondary" disabled={busy} onClick={post}>
                  <Send />
                  Post saved bill
                </Button>
              )}
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
                Cancel
              </Button>
            </div>
          </form>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
