import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Trash2, LoaderCircle, Send, ReceiptText, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { postInvoice, recordReceipt, reverseInvoice, saveInvoice } from "@/lib/books.functions";
import {
  addDays,
  calculateInvoiceTotals,
  formatMoney,
  invoiceSchema,
  receiptSchema,
  reverseSchema,
  type InvoiceLineInput,
} from "@/lib/books";
import type { getBooks } from "@/lib/books.functions";
import { useFormErrors } from "@/hooks/use-form-errors";
import { PostingConfirm, type ConfirmRow } from "./posting-confirm";
import { useBooksToday } from "./books-zone";

type BooksData = Awaited<ReturnType<typeof getBooks>>;
type Props = {
  organisationId: string;
  legalEntityId: string;
  currency: string;
  invoiceId: string | null;
  data: BooksData;
  onClose: () => void;
};
export function InvoiceEditor({
  organisationId,
  legalEntityId,
  currency: entityCurrency,
  invoiceId,
  data,
  onClose,
}: Props) {
  const existing = data.invoices.find((invoice) => invoice.id === invoiceId);
  const today = useBooksToday();
  const fe = useFormErrors();
  // Keeps the saved draft so a retry after a failed posting updates it instead of creating another.
  const [savedId, setSavedId] = useState<string | null>(existing?.id ?? null);
  const [draftKey] = useState(() => crypto.randomUUID());
  const [confirm, setConfirm] = useState<{
    title: string;
    label: string;
    rows: ConfirmRow[];
    run: () => Promise<void>;
  } | null>(null);
  const readOnly = Boolean(existing && existing.status !== "draft");
  const revenueAccounts = data.accounts.filter(
    (account) => account.active && ["revenue", "other_income"].includes(account.account_type),
  );
  const depositAccounts = data.accounts.filter(
    (account) =>
      account.active && (account.cash_equivalent || ["bank", "cash", "mobile_money"].includes(account.system_key ?? "")),
  );
  const existingLines = data.lines
    .filter((line) => line.invoice_id === invoiceId)
    .sort((a, b) => a.position - b.position);
  const blankLine = (): InvoiceLineInput => ({
    description: "",
    revenueAccountId: revenueAccounts[0]?.id ?? "",
    quantity: 1,
    unitPrice: 0,
    discountRate: 0,
    taxRateId: "",
  });
  const [customerId, setCustomerId] = useState(
    existing?.customer_id ?? "",
  );
  const [issueDate, setIssueDate] = useState(existing?.issue_date ?? today);
  const [dueDate, setDueDate] = useState(
    existing?.due_date ?? addDays(today, data.settings?.payment_terms_days ?? 30),
  );
  const [reference, setReference] = useState(existing?.customer_reference ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [taxMode, setTaxMode] = useState<"exclusive" | "inclusive">(
    (existing?.tax_mode as "exclusive" | "inclusive") ?? "exclusive",
  );
  const [lines, setLines] = useState<InvoiceLineInput[]>(
    existingLines.length
      ? existingLines.map((line) => ({
          description: line.description,
          revenueAccountId: line.revenue_account_id,
          quantity: line.quantity,
          unitPrice: line.unit_price,
          discountRate: line.discount_rate,
          taxRateId: line.tax_rate_id ?? "",
        }))
      : [blankLine()],
  );
  const [busy, setBusy] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptAmount, setReceiptAmount] = useState(
    existing ? existing.total - existing.amount_paid : 0,
  );
  const [receiptDate, setReceiptDate] = useState(today);
  const [depositAccountId, setDepositAccountId] = useState(
    depositAccounts.find((account) => account.system_key === "bank")?.id ??
      depositAccounts[0]?.id ??
      "",
  );
  const [receiptReference, setReceiptReference] = useState("");
  const [receiptKey] = useState(() => crypto.randomUUID());
  const [reverseOpen, setReverseOpen] = useState(false);
  const [reason, setReason] = useState("");
  const save = useServerFn(saveInvoice);
  const post = useServerFn(postInvoice);
  const receipt = useServerFn(recordReceipt);
  const reverse = useServerFn(reverseInvoice);
  const queryClient = useQueryClient();
  const totals = calculateInvoiceTotals(lines, data.taxes, taxMode);
  const currency = existing?.currency ?? entityCurrency;
  const outstanding = existing ? Math.max(0, existing.total - existing.amount_paid) : 0;
  const effectiveTaxes = data.taxes.filter(
    (tax) =>
      tax.active &&
      tax.effective_from <= issueDate &&
      (!tax.effective_to || tax.effective_to >= issueDate) &&
      (data.settings?.tax_registered || tax.rate === 0),
  );
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: ["organisation", organisationId, "books", legalEntityId],
    });
  function updateLine(index: number, patch: Partial<InvoiceLineInput>) {
    setLines((current) =>
      current.map((line, position) => (position === index ? { ...line, ...patch } : line)),
    );
  }
  const customerName = (id: string) =>
    data.customers.find((customer) => customer.id === id)?.name ?? "Customer";
  async function submit(postAfterSave: boolean) {
    const parsed = fe.check(invoiceSchema, {
      organisationId,
      legalEntityId,
      ...(savedId ? { id: savedId } : {}),
      idempotencyKey: draftKey,
      customerId,
      issueDate,
      dueDate,
      customerReference: reference,
      notes,
      taxMode,
      lines,
    });
    if (!parsed) return;
    const run = async () => {
      setBusy(true);
      let saved = false;
      try {
        const id = await save({ data: parsed });
        saved = true;
        setSavedId(id);
        if (postAfterSave) await post({ data: { organisationId, legalEntityId, invoiceId: id } });
        await refresh();
        toast.success(postAfterSave ? "Invoice posted to the ledger" : "Draft invoice saved");
        onClose();
      } catch (cause) {
        if (saved) {
          await refresh();
          fe.fail(
            new Error(
              `Your invoice was saved as a draft but could not be posted: ${cause instanceof Error ? cause.message : "please try again"}. Correct this and try again — the same draft will be updated.`,
            ),
            "Unable to post invoice",
          );
        } else fe.fail(cause, "Unable to save invoice");
      } finally {
        setBusy(false);
        setConfirm(null);
      }
    };
    if (!postAfterSave) return run();
    setConfirm({
      title: "Post this invoice?",
      label: "Post invoice",
      rows: [
        { label: "Invoice date", value: parsed.issueDate },
        { label: "Customer", value: customerName(parsed.customerId) },
        { label: "Total", value: formatMoney(totals.total, currency) },
      ],
      run,
    });
  }
  function submitReceipt(event: React.FormEvent) {
    event.preventDefault();
    if (!existing) return;
    const parsed = fe.check(receiptSchema, {
      organisationId,
      legalEntityId,
      invoiceId: existing.id,
      amount: receiptAmount,
      paymentDate: receiptDate,
      depositAccountId,
      reference: receiptReference,
      idempotencyKey: receiptKey,
    });
    if (!parsed) return;
    setConfirm({
      title: "Record this payment received?",
      label: "Record payment",
      rows: [
        { label: "Payment date", value: parsed.paymentDate },
        { label: "Customer", value: customerName(existing.customer_id) },
        { label: "Amount", value: formatMoney(parsed.amount, currency) },
        {
          label: "Deposit to",
          value:
            depositAccounts.find((account) => account.id === parsed.depositAccountId)?.name ?? "—",
        },
      ],
      run: async () => {
        setBusy(true);
        try {
          await receipt({ data: parsed });
          await refresh();
          toast.success("Receipt posted and allocated to the invoice");
          onClose();
        } catch (cause) {
          fe.fail(cause, "Unable to record receipt");
        } finally {
          setBusy(false);
          setConfirm(null);
        }
      },
    });
  }
  function submitReverse(event: React.FormEvent) {
    event.preventDefault();
    if (!existing) return;
    const parsed = fe.check(reverseSchema, {
      organisationId,
      legalEntityId,
      invoiceId: existing.id,
      reason,
    });
    if (!parsed) return;
    setConfirm({
      title: "Reverse this invoice?",
      label: "Post reversal",
      rows: [
        { label: "Reversal date", value: today },
        { label: "Customer", value: customerName(existing.customer_id) },
        { label: "Total reversed", value: formatMoney(existing.total, currency) },
      ],
      run: async () => {
        setBusy(true);
        try {
          await reverse({ data: parsed });
          await refresh();
          toast.success("Reversal journal posted");
          onClose();
        } catch (cause) {
          fe.fail(cause, "Unable to reverse invoice");
        } finally {
          setBusy(false);
          setConfirm(null);
        }
      },
    });
  }
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
    >
      <DialogContent className="invoice-dialog">
        <DialogTitle>
          {existing?.invoice_number ?? (existing ? "Edit draft invoice" : "New customer invoice")}
        </DialogTitle>
        <DialogDescription>
          {readOnly
            ? "Issued accounting documents are immutable. Receipts and corrections create separate journals."
            : "Drafts do not affect reports. Posting creates a balanced, immutable journal."}
        </DialogDescription>
        {readOnly && existing ? (
          <>
            <div className="invoice-document-meta">
              <span>
                Customer
                <strong>
                  {data.customers.find((customer) => customer.id === existing.customer_id)?.name ??
                    "Customer"}
                </strong>
              </span>
              <span>
                Issue date<strong>{existing.issue_date}</strong>
              </span>
              <span>
                Due date<strong>{existing.due_date}</strong>
              </span>
              <span>
                Status
                <strong>
                  {existing.status === "void"
                    ? "Reversed"
                    : existing.payment_status.replaceAll("_", " ")}
                </strong>
              </span>
            </div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>DESCRIPTION</th>
                    <th>QTY</th>
                    <th>RATE</th>
                    <th>NET</th>
                    <th>TAX</th>
                    <th>TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {existingLines.map((line) => (
                    <tr key={line.id}>
                      <td>{line.description}</td>
                      <td>{line.quantity}</td>
                      <td>{formatMoney(line.unit_price, currency)}</td>
                      <td>{formatMoney(line.net_amount, currency)}</td>
                      <td>{formatMoney(line.tax_amount, currency)}</td>
                      <td>{formatMoney(line.line_total, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <InvoiceTotals
              subtotal={existing.subtotal}
              discount={existing.discount_total}
              tax={existing.tax_total}
              total={existing.total}
              currency={currency}
            />
            <div className="invoice-balance">
              <span>
                Paid<strong>{formatMoney(existing.amount_paid, currency)}</strong>
              </span>
              <span>
                Outstanding<strong>{formatMoney(outstanding, currency)}</strong>
              </span>
              <span>
                Journal<strong>{existing.journal_entry_id ? "Posted" : "—"}</strong>
              </span>
            </div>
            {existing.status === "issued" && outstanding > 0 && data.canPost && (
              <div className="invoice-action-section">
                {!receiptOpen ? (
                  <Button
                    onClick={() => {
                      setReceiptAmount(outstanding);
                      setReceiptOpen(true);
                      fe.clear();
                    }}
                  >
                    <ReceiptText />
                    Record payment received
                  </Button>
                ) : (
                  <form onSubmit={submitReceipt} className="receipt-form" noValidate>
                    <h3>Record payment received</h3>
                    <div className="books-form-grid">
                      <label>
                        Amount
                        <Input
                          {...fe.field("amount")} aria-label="Receipt amount"
                          type="number"
                          min="0.01"
                          max={outstanding}
                          step="0.01"
                          required
                          value={receiptAmount}
                          onChange={(event) => setReceiptAmount(Number(event.target.value))}
                        />
                      {fe.error("amount")}</label>
                      <label>
                        Payment date
                        <Input
                          {...fe.field("paymentDate")} aria-label="Receipt date"
                          type="date"
                          required
                          value={receiptDate}
                          onChange={(event) => setReceiptDate(event.target.value)}
                        />
                      {fe.error("paymentDate")}</label>
                      <label>
                        Deposit to
                        <select
                          {...fe.field("depositAccountId")} aria-label="Deposit account"
                          value={depositAccountId}
                          onChange={(event) => setDepositAccountId(event.target.value)}
                          required
                        >
                          {depositAccounts.map((account) => (
                            <option key={account.id} value={account.id}>
                              {account.code} · {account.name}
                            </option>
                          ))}
                        </select>
                      {fe.error("depositAccountId")}</label>
                      <label>
                        Reference
                        <Input
                          {...fe.field("reference")} aria-label="Receipt reference"
                          maxLength={120}
                          value={receiptReference}
                          onChange={(event) => setReceiptReference(event.target.value)}
                          placeholder="Receipt or transaction reference"
                        />
                      {fe.error("reference")}</label>
                    </div>
                    <div className="form-actions">
                      <Button type="button" variant="outline" onClick={() => setReceiptOpen(false)}>
                        Cancel
                      </Button>
                      <Button disabled={busy} type="submit">
                        {busy ? <LoaderCircle className="animate-spin" /> : <ReceiptText />}Record
                        payment
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}
            {existing.status === "issued" && existing.amount_paid === 0 && data.canPost && (
              <div className="invoice-action-section">
                {!reverseOpen ? (
                  <Button variant="outline" onClick={() => setReverseOpen(true)}>
                    <RotateCcw />
                    Reverse invoice
                  </Button>
                ) : (
                  <form onSubmit={submitReverse} className="platform-form" noValidate>
                    <label>
                      Reason for reversal
                      <Input
                        {...fe.field("reason")} aria-label="Reversal reason"
                        required
                        minLength={5}
                        maxLength={500}
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder="Explain why this invoice must be reversed"
                      />
                    {fe.error("reason")}</label>
                    <div className="form-actions">
                      <Button type="button" variant="outline" onClick={() => setReverseOpen(false)}>
                        Cancel
                      </Button>
                      <Button type="submit" variant="destructive" disabled={busy}>
                        Post reversal
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="invoice-edit-form">
            <div className="books-form-grid">
              <label>
                Customer
                <select
                  {...fe.field("customerId")} aria-label="Invoice customer"
                  required
                  value={customerId}
                  onChange={(event) => setCustomerId(event.target.value)}
                >
                  <option value="">Select customer</option>
                  {data.customers
                    .filter((customer) => ["customer", "both"].includes(customer.kind))
                    .map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.name}
                      </option>
                    ))}
                </select>
              {fe.error("customerId")}</label>
              <label>
                Customer reference
                <Input
                  {...fe.field("customerReference")} aria-label="Customer invoice reference"
                  maxLength={120}
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  placeholder="Purchase order or reference"
                />
              {fe.error("customerReference")}</label>
              <label>
                Issue date
                <Input
                  {...fe.field("issueDate")} aria-label="Invoice issue date"
                  type="date"
                  required
                  value={issueDate}
                  onChange={(event) => setIssueDate(event.target.value)}
                />
              {fe.error("issueDate")}</label>
              <label>
                Due date
                <Input
                  {...fe.field("dueDate")} aria-label="Invoice due date"
                  type="date"
                  required
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                />
              {fe.error("dueDate")}</label>
            </div>
            <div className="invoice-lines-heading">
              <h3>Line items</h3>
              <label>
                Prices are
                <select
                  aria-label="Invoice tax mode"
                  value={taxMode}
                  onChange={(event) => setTaxMode(event.target.value as "exclusive" | "inclusive")}
                >
                  <option value="exclusive">Tax exclusive</option>
                  <option value="inclusive">Tax inclusive</option>
                </select>
              </label>
            </div>
            <div className="invoice-lines">
              {lines.map((line, index) => (
                <div className="invoice-line" key={index}>
                  <label>
                    Description
                    <Input
                      {...fe.field(`lines.${index}.description`)} aria-label={`Line ${index + 1} description`}
                      required
                      maxLength={300}
                      value={line.description}
                      onChange={(event) => updateLine(index, { description: event.target.value })}
                      placeholder="Product or service"
                    />
                  {fe.error(`lines.${index}.description`)}</label>
                  <label>
                    Revenue account
                    <select
                      {...fe.field(`lines.${index}.revenueAccountId`)} aria-label={`Line ${index + 1} revenue account`}
                      required
                      value={line.revenueAccountId}
                      onChange={(event) =>
                        updateLine(index, { revenueAccountId: event.target.value })
                      }
                    >
                      {revenueAccounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.code} · {account.name}
                        </option>
                      ))}
                    </select>
                  {fe.error(`lines.${index}.revenueAccountId`)}</label>
                  <label>
                    Quantity
                    <Input
                      {...fe.field(`lines.${index}.quantity`)} aria-label={`Line ${index + 1} quantity`}
                      type="number"
                      min="0.0001"
                      step="0.0001"
                      required
                      value={line.quantity}
                      onChange={(event) =>
                        updateLine(index, { quantity: Number(event.target.value) })
                      }
                    />
                  {fe.error(`lines.${index}.quantity`)}</label>
                  <label>
                    Unit price
                    <Input
                      {...fe.field(`lines.${index}.unitPrice`)} aria-label={`Line ${index + 1} unit price`}
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={line.unitPrice}
                      onChange={(event) =>
                        updateLine(index, { unitPrice: Number(event.target.value) })
                      }
                    />
                  {fe.error(`lines.${index}.unitPrice`)}</label>
                  <label>
                    Discount %
                    <Input
                      {...fe.field(`lines.${index}.discountRate`)} aria-label={`Line ${index + 1} discount`}
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={line.discountRate}
                      onChange={(event) =>
                        updateLine(index, { discountRate: Number(event.target.value) })
                      }
                    />
                  {fe.error(`lines.${index}.discountRate`)}</label>
                  <label>
                    Tax
                    <select
                      {...fe.field(`lines.${index}.taxRateId`)} aria-label={`Line ${index + 1} tax`}
                      value={line.taxRateId}
                      onChange={(event) => updateLine(index, { taxRateId: event.target.value })}
                    >
                      <option value="">No tax</option>
                      {effectiveTaxes.map((tax) => (
                        <option key={tax.id} value={tax.id}>
                          {tax.code} · {tax.rate}%
                        </option>
                      ))}
                    </select>
                  {fe.error(`lines.${index}.taxRateId`)}</label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove line ${index + 1}`}
                    disabled={lines.length === 1}
                    onClick={() =>
                      setLines((current) => current.filter((_, position) => position !== index))
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => setLines((current) => [...current, blankLine()])}
            >
              <Plus />
              Add invoice line
            </Button>
            <label>
              Notes
              <textarea
                {...fe.field("notes")} aria-label="Invoice notes"
                maxLength={2000}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Payment instructions or invoice notes"
              />
            {fe.error("notes")}</label>
            <InvoiceTotals {...totals} currency={currency} />
            <div className="form-actions">
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
                Cancel
              </Button>
              {data.canManage && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => submit(false)}
                >
                  {busy ? <LoaderCircle className="animate-spin" /> : null}Save draft
                </Button>
              )}
              {data.canPost && (
                <Button type="button" disabled={busy} onClick={() => submit(true)}>
                  {busy ? <LoaderCircle className="animate-spin" /> : <Send />}Save & post
                </Button>
              )}
            </div>
          </div>
        )}
        {fe.summary}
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
function InvoiceTotals({
  subtotal,
  discount,
  tax,
  total,
  currency,
}: {
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  currency: string;
}) {
  return (
    <div className="invoice-totals">
      <span>
        Net subtotal<strong>{formatMoney(subtotal, currency)}</strong>
      </span>
      <span>
        Discount<strong>{formatMoney(discount, currency)}</strong>
      </span>
      <span>
        Tax<strong>{formatMoney(tax, currency)}</strong>
      </span>
      <span>
        Total<strong>{formatMoney(total, currency)}</strong>
      </span>
    </div>
  );
}
