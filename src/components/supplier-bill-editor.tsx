import { useEffect, useState } from "react";
import { AttachmentsButton } from "./books-extras";
import { Plus, Trash2, Send, CreditCard, Save } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { addDays, formatMoney } from "@/lib/books";
import { useFormErrors } from "@/hooks/use-form-errors";
import { PostingConfirm, type ConfirmRow } from "./posting-confirm";
import { useAutosave } from "@/hooks/use-autosave";
import { PartyForm } from "./books-parties";
import { UserPlus } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useBooksToday } from "./books-zone";
import {
  purchasePayloadSchema,
  purchaseTotals,
  supplierPaymentSchema,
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
  onSupplierAdded,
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
  onSupplierAdded: () => Promise<unknown>;
}) {
  const bill = detail?.bill;
  const today = useBooksToday();
  const fe = useFormErrors();
  // Keeps the saved draft so a retry after a failed posting updates it instead of creating another.
  const [savedId, setSavedId] = useState<string | null>(bill?.id ?? null);
  const [draftKey] = useState(() => crypto.randomUUID());
  const [confirm, setConfirm] = useState<{
    title: string;
    label: string;
    rows: ConfirmRow[];
    run: () => Promise<void>;
  } | null>(null);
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
          supplierId: bill?.supplier_id ?? "",
          issueDate: bill?.issue_date ?? today,
          dueDate: bill?.due_date ?? addDays(today, 30),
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
  const posted = bill?.status === "posted";
  const [newSupplier, setNewSupplier] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Unfinished progress is saved privately in Lovable Cloud until the draft is saved or discarded.
  const autosave = useAutosave(
    `vermaak-${isOrder ? "order" : "bill"}:${organisationId}:${legalEntityId}:${bill?.id ?? "new"}`,
    payload,
    !posted && !orderPayload,
  );
  const [restoredNotice, setRestoredNotice] = useState(Boolean(autosave.restored));
  useEffect(() => {
    if (autosave.restored) { setPayload(autosave.restored); setRestoredNotice(true); }
  }, [autosave.restored]);
  const requestClose = () => (autosave.dirty && !busy ? setLeaving(true) : onClose());
  const [payOpen, setPayOpen] = useState(false);
  const [payment, setPayment] = useState(() => ({
    amount: bill ? bill.total - bill.amount_paid : 0,
    paymentDate: today,
    accountId: moneyAccounts[0]?.id ?? "",
    reference: "",
    idempotencyKey: crypto.randomUUID(),
  }));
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
  const supplierName = (id: string) => data.customers.find((p) => p.id === id)?.name ?? "Supplier";
  async function persist(valid: PurchasePayload) {
    const result = await execute(
      isOrder
        ? { organisationId, legalEntityId, action: "saveOrder", payload: valid }
        : {
            organisationId,
            legalEntityId,
            action: "saveBill",
            id: savedId,
            payload: { ...valid, idempotencyKey: draftKey },
          },
    );
    if (!isOrder && result.id) setSavedId(result.id);
    return result.id;
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const valid = fe.check(purchasePayloadSchema, payload);
    if (!valid) return;
    try {
      await persist(valid);
      autosave.clear(payload);
      onClose();
    } catch (cause) {
      fe.fail(cause, "Unable to save purchase");
    }
  }
  function saveAndPost() {
    const valid = fe.check(purchasePayloadSchema, payload);
    if (!valid) return;
    setConfirm({
      title: "Finalise this supplier bill?",
      label: "Finalise bill",
      rows: [
        { label: "Bill date", value: valid.issueDate },
        { label: "Supplier", value: supplierName(valid.supplierId) },
        { label: "Total", value: formatMoney(totals.total, currency) },
      ],
      run: async () => {
        let id: string | null = null;
        try {
          id = await persist(valid);
          if (!id) throw new Error("The bill could not be saved");
          autosave.clear(valid);
          await execute({ organisationId, legalEntityId, action: "postBill", id });
          onClose();
        } catch (cause) {
          fe.fail(
            id
              ? new Error(
                  `Your bill was saved as a draft but could not be finalised: ${cause instanceof Error ? cause.message : "please try again"}. Correct this and try again — the same draft will be updated.`,
                )
              : cause,
            "Unable to save bill",
          );
        } finally {
          setConfirm(null);
        }
      },
    });
  }
  function pay(event: React.FormEvent) {
    event.preventDefault();
    if (!bill) return;
    const valid = fe.check(supplierPaymentSchema, payment);
    if (!valid) return;
    setConfirm({
      title: "Record this supplier payment?",
      label: "Record payment",
      rows: [
        { label: "Payment date", value: valid.paymentDate },
        { label: "Supplier", value: supplierName(bill.supplier_id) },
        { label: "Amount", value: formatMoney(valid.amount, currency) },
        { label: "Pay from", value: moneyAccounts.find((a) => a.id === valid.accountId)?.name ?? "—" },
      ],
      run: async () => {
        try {
          await execute({
            organisationId,
            legalEntityId,
            action: "payBill",
            id: bill.id,
            payload: valid,
          });
          onClose();
        } catch (cause) {
          fe.fail(cause, "Unable to record payment");
        } finally {
          setConfirm(null);
        }
      },
    });
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) requestClose();
      }}
    >
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogTitle>
          {isOrder ? "New purchase order" : (bill?.bill_number ?? "New supplier bill")}
        </DialogTitle>
        <DialogDescription>
          {posted
            ? `Finalised · ${bill.currency} · ${bill.issue_date}`
            : isOrder
              ? "Purchase order draft"
              : "Supplier bill draft"}
        </DialogDescription>
        {posted ? (
          <>
            <div className="row-actions"><AttachmentsButton scope={{ organisationId, legalEntityId }} recordType="bill" recordId={bill.id} canManage={data.canManage} label="Attached files" /></div>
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
              <form onSubmit={pay} className="finance-form-grid" noValidate>
                <label>
                  Amount
                  <Input
                    {...fe.field("amount")} aria-label="Supplier payment amount"
                    type="number"
                    min="0.01"
                    max={bill.total - bill.amount_paid}
                    step="0.01"
                    value={payment.amount}
                    onChange={(e) => setPayment((v) => ({ ...v, amount: Number(e.target.value) }))}
                    required
                  />
                {fe.error("amount")}</label>
                <label>
                  Payment date
                  <Input
                    {...fe.field("paymentDate")} aria-label="Supplier payment date"
                    type="date"
                    min={bill.issue_date}
                    value={payment.paymentDate}
                    onChange={(e) => setPayment((v) => ({ ...v, paymentDate: e.target.value }))}
                    required
                  />
                {fe.error("paymentDate")}</label>
                <label>
                  Pay from
                  <select
                    {...fe.field("accountId")} aria-label="Supplier payment account"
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
                {fe.error("accountId")}</label>
                <label>
                  Reference
                  <Input
                    {...fe.field("reference")} value={payment.reference}
                    onChange={(e) => setPayment((v) => ({ ...v, reference: e.target.value }))}
                    maxLength={120}
                  />
                {fe.error("reference")}</label>
                <Button type="submit" disabled={busy}>
                  <CreditCard />
                  Record payment
                </Button>
              </form>
            )}
          </>
        ) : (
          <form onSubmit={save} noValidate>
            <div className="finance-form-grid">
              <label>
                Supplier
                <select
                  {...fe.field("supplierId")} aria-label="Purchase supplier"
                  value={payload.supplierId}
                  onChange={(e) => setPayload((v) => ({ ...v, supplierId: e.target.value }))}
                  required
                >
                  <option value="">Select supplier</option>
                  {data.customers
                    .filter((p) => ["supplier", "both"].includes(p.kind) && (!p.archived_at || p.id === payload.supplierId))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              {fe.error("supplierId")}
                {data.canManage && (
                  <Button type="button" variant="link" className="inline-add" onClick={() => setNewSupplier(true)}>
                    <UserPlus />
                    New supplier
                  </Button>
                )}
              </label>
              <label>
                Supplier reference
                <Input
                  {...fe.field("reference")} aria-label="Purchase reference"
                  value={payload.reference}
                  onChange={(e) => setPayload((v) => ({ ...v, reference: e.target.value }))}
                  maxLength={120}
                />
              {fe.error("reference")}</label>
              <label>
                {isOrder ? "Order date" : "Bill date"}
                <Input
                  {...fe.field("issueDate")} aria-label="Purchase date"
                  type="date"
                  value={payload.issueDate}
                  onChange={(e) => setPayload((v) => ({ ...v, issueDate: e.target.value }))}
                  required
                />
              {fe.error("issueDate")}</label>
              <label>
                Due date
                <Input
                  {...fe.field("dueDate")} aria-label="Purchase due date"
                  type="date"
                  value={payload.dueDate}
                  min={payload.issueDate}
                  onChange={(e) => setPayload((v) => ({ ...v, dueDate: e.target.value }))}
                  required
                />
              {fe.error("dueDate")}</label>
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
                        {...fe.field(`lines.${index}.description`)} aria-label={`Purchase line ${index + 1} description`}
                        value={line.description}
                        onChange={(e) => updateLine(index, { description: e.target.value })}
                        maxLength={300}
                        required
                      />
                    {fe.error(`lines.${index}.description`)}</label>
                    <label>
                      Expense / asset account
                      <select
                        {...fe.field(`lines.${index}.accountId`)} aria-label={`Purchase line ${index + 1} account`}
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
                    {fe.error(`lines.${index}.accountId`)}</label>
                    <label>
                      Quantity
                      <Input
                        {...fe.field(`lines.${index}.quantity`)} aria-label={`Purchase line ${index + 1} quantity`}
                        type="number"
                        min="0.000001"
                        step="any"
                        value={line.quantity}
                        onChange={(e) => updateLine(index, { quantity: Number(e.target.value) })}
                        required
                      />
                    {fe.error(`lines.${index}.quantity`)}</label>
                    <label>
                      Unit price
                      <Input
                        {...fe.field(`lines.${index}.unitPrice`)} aria-label={`Purchase line ${index + 1} price`}
                        type="number"
                        min="0"
                        step="any"
                        value={line.unitPrice}
                        onChange={(e) => updateLine(index, { unitPrice: Number(e.target.value) })}
                        required
                      />
                    {fe.error(`lines.${index}.unitPrice`)}</label>
                    <label>
                      Discount %
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="any"
                        {...fe.field(`lines.${index}.discountRate`)} value={line.discountRate}
                        onChange={(e) =>
                          updateLine(index, { discountRate: Number(e.target.value) })
                        }
                      />
                    {fe.error(`lines.${index}.discountRate`)}</label>
                    <label>
                      Tax
                      <select
                        {...fe.field(`lines.${index}.taxRateId`)} aria-label={`Purchase line ${index + 1} tax`}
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
                    {fe.error(`lines.${index}.taxRateId`)}</label>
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
              {!isOrder && data.canPost && data.canManage && (
                <Button type="button" variant="secondary" disabled={busy} onClick={saveAndPost}>
                  <Send />
                  Save & finalise
                </Button>
              )}
              <Button type="button" variant="outline" disabled={busy} onClick={requestClose}>
                Cancel
              </Button>
            </div>
          </form>
        )}
        {fe.summary}
        {restoredNotice && !posted && (
          <div className="section-note restored-note" role="status">
            We restored changes you had not saved.
            <Button
              variant="link"
              onClick={() => {
                autosave.clear();
                onClose();
              }}
            >
              Discard them
            </Button>
            <Button variant="link" onClick={() => setRestoredNotice(false)}>
              Keep
            </Button>
          </div>
        )}
        {newSupplier && (
          <PartyForm
            organisationId={organisationId}
            kind="supplier"
            onClose={() => setNewSupplier(false)}
            onSaved={(id) => {
              setNewSupplier(false);
              void onSupplierAdded().then(() => setPayload((v) => ({ ...v, supplierId: id })));
            }}
          />
        )}
        <AlertDialog open={leaving} onOpenChange={setLeaving}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
              <AlertDialogDescription>This form has changes that are not saved as a draft yet.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep editing</AlertDialogCancel>
              <Button
                variant="destructive"
                onClick={() => {
                  autosave.clear();
                  onClose();
                }}
              >
                Discard changes
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <PostingConfirm
          open={confirm !== null}
          title={confirm?.title ?? ""}
          rows={confirm?.rows ?? []}
          confirmLabel={confirm?.label ?? "Confirm"}
          busy={busy}
          onConfirm={() => void confirm?.run()}
          onCancel={() => setConfirm(null)}
        />
      </DialogContent>
    </Dialog>
  );
}
