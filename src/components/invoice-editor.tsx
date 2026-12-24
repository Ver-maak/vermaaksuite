import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Copy, Eye, Plus, Trash2, LoaderCircle, Send, ReceiptText, RotateCcw, UserPlus } from "lucide-react";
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
import { invoiceDetailOptions } from "@/lib/books-daily.queries";
import type { InvoiceDetail, InvoiceDocument, ItemRow } from "@/lib/books-daily";
import { useAutosave } from "@/hooks/use-autosave";
import { InvoiceOutput, InvoicePaper, ReceiptList, SharePanel } from "./invoice-document";
import { AttachmentsButton } from "./books-extras";
import { PartyForm } from "./books-parties";
import { Term } from "./books-list";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type BooksData = Awaited<ReturnType<typeof getBooks>>;
type Props = {
  organisationId: string;
  legalEntityId: string;
  currency: string;
  invoiceId: string | null;
  data: BooksData;
  items: ItemRow[];
  prefill?: InvoicePrefill | undefined;
  onClose: () => void;
  onDuplicate: (prefill: InvoicePrefill) => void;
};
/** What a duplicated invoice starts with: the same customer and lines, with new dates. */
export type InvoicePrefill = {
  customerId: string;
  reference: string;
  notes: string;
  taxMode: "exclusive" | "inclusive";
  lines: InvoiceLineInput[];
};
/** Opens a new invoice straight away, or loads an existing one before showing it. */
export function InvoiceEditor(props: Props) {
  const detail = useQuery({
    ...invoiceDetailOptions(props.organisationId, props.legalEntityId, props.invoiceId ?? ""),
    enabled: Boolean(props.invoiceId),
  });
  if (!props.invoiceId) return <InvoiceForm {...props} />;
  if (detail.data) return <InvoiceForm {...props} detail={detail.data} key={detail.data.invoice.status} />;
  return (
    <Dialog open onOpenChange={(value) => !value && props.onClose()}>
      <DialogContent>
        <DialogTitle>Invoice</DialogTitle>
        <DialogDescription>{detail.isError ? "This invoice could not be opened." : "Opening the invoice…"}</DialogDescription>
        {detail.isError ? (
          <div className="empty-state">
            <p role="alert">{detail.error.message}</p>
            <Button variant="outline" onClick={() => detail.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <div className="empty-state" role="status">
            <LoaderCircle className="animate-spin" />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
function InvoiceForm({
  organisationId,
  legalEntityId,
  currency: entityCurrency,
  invoiceId,
  data,
  items,
  prefill,
  detail,
  onClose,
  onDuplicate,
}: Props & { detail?: InvoiceDetail }) {
  const existing = detail?.invoice;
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
  const existingLines = [...(detail?.lines ?? [])].sort((a, b) => a.position - b.position);
  const blankLine = (): InvoiceLineInput => ({
    description: "",
    revenueAccountId: revenueAccounts[0]?.id ?? "",
    quantity: 1,
    unitPrice: 0,
    discountRate: 0,
    taxRateId: "",
  });
  const [customerId, setCustomerId] = useState(existing?.customer_id ?? prefill?.customerId ?? "");
  const [issueDate, setIssueDate] = useState(existing?.issue_date ?? today);
  const [dueDate, setDueDate] = useState(
    existing?.due_date ?? addDays(today, data.settings?.payment_terms_days ?? 30),
  );
  const [reference, setReference] = useState(existing?.customer_reference ?? prefill?.reference ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? prefill?.notes ?? "");
  const [taxMode, setTaxMode] = useState<"exclusive" | "inclusive">(
    (existing?.tax_mode as "exclusive" | "inclusive" | undefined) ?? prefill?.taxMode ?? "exclusive",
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
      : prefill?.lines.length
        ? prefill.lines
        : [blankLine()],
  );
  const [newCustomer, setNewCustomer] = useState(false);
  const [preview, setPreview] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Unfinished progress is saved privately in Lovable Cloud until the draft is saved or discarded.
  const snapshot = { customerId, issueDate, dueDate, reference, notes, taxMode, lines };
  const autosave = useAutosave(
    `vermaak-invoice:${organisationId}:${legalEntityId}:${invoiceId ?? "new"}`,
    snapshot,
    !readOnly && !prefill,
  );
  const [restoredNotice, setRestoredNotice] = useState(Boolean(autosave.restored));
  useEffect(() => {
    const saved = autosave.restored;
    if (!saved) return;
    setRestoredNotice(true);
    setCustomerId(saved.customerId);
    setIssueDate(saved.issueDate);
    setDueDate(saved.dueDate);
    setReference(saved.reference);
    setNotes(saved.notes);
    setTaxMode(saved.taxMode);
    if (Array.isArray(saved.lines) && saved.lines.length) setLines(saved.lines);
  }, [autosave.restored]);
  const unsaved = autosave.dirty || Boolean(prefill && !readOnly);
  const requestClose = () => (unsaved && !busy ? setLeaving(true) : onClose());
  const customers = data.customers.filter(
    (customer) =>
      ["customer", "both"].includes(customer.kind) &&
      (!customer.archived_at || customer.id === customerId),
  );
  const activeItems = items.filter((item) => !item.archived_at);
  function draftDocument(): InvoiceDocument {
    const party = data.customers.find((customer) => customer.id === customerId);
    const settings = data.settings;
    return {
      business: {
        name: settings?.business_name || "Your business",
        address: settings?.business_address ?? "",
        phone: settings?.business_phone ?? "",
        email: settings?.business_email ?? "",
        tin: settings?.business_tin ?? "",
        vatNumber: settings?.tax_registered ? settings.tax_registration_number : "",
        paymentInstructions: settings?.payment_instructions ?? "",
        logo: settings?.logo_data ?? "",
      },
      customer: {
        name: party?.name ?? "Customer not chosen yet",
        address: party?.billing_address ?? "",
        email: party?.email ?? "",
        telephone: party?.telephone ?? "",
        tin: party?.tax_id ?? "",
      },
      invoice: {
        id: savedId ?? "draft",
        number: "Draft",
        status: "draft",
        paymentStatus: "unpaid",
        issueDate,
        dueDate,
        reference,
        notes,
        taxMode,
        currency: entityCurrency,
        subtotal: totals.subtotal,
        discount: totals.discount,
        tax: totals.tax,
        total: totals.total,
        paid: 0,
      },
      lines: lines.map((line) => {
        const one = calculateInvoiceTotals([line], data.taxes, taxMode);
        const tax = data.taxes.find((item) => item.id === line.taxRateId);
        return {
          description: line.description,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          discountRate: line.discountRate,
          net: one.subtotal,
          tax: one.tax,
          total: one.total,
          taxLabel: tax ? `${tax.code} ${tax.rate}%` : "",
        };
      }),
    };
  }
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
        autosave.clear(snapshot);
        if (postAfterSave) await post({ data: { organisationId, legalEntityId, invoiceId: id } });
        await refresh();
        toast.success(postAfterSave ? "Invoice finalised and added to your accounts" : "Draft invoice saved");
        onClose();
      } catch (cause) {
        if (saved) {
          await refresh();
          fe.fail(
            new Error(
              `Your invoice was saved as a draft but could not be finalised: ${cause instanceof Error ? cause.message : "please try again"}. Correct this and try again — the same draft will be updated.`,
            ),
            "Unable to finalise the invoice",
          );
        } else fe.fail(cause, "Unable to save invoice");
      } finally {
        setBusy(false);
        setConfirm(null);
      }
    };
    if (!postAfterSave) return run();
    setConfirm({
      title: "Finalise this invoice?",
      label: "Finalise invoice",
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
          toast.success("Payment recorded against the invoice");
          onClose();
        } catch (cause) {
          fe.fail(cause, "Unable to record the payment");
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
      title: "Cancel this invoice?",
      label: "Cancel invoice",
      rows: [
        { label: "Cancelled on", value: today },
        { label: "Customer", value: customerName(existing.customer_id) },
        { label: "Amount cancelled", value: formatMoney(existing.total, currency) },
      ],
      run: async () => {
        setBusy(true);
        try {
          await reverse({ data: parsed });
          await refresh();
          toast.success("Invoice cancelled. A reversing entry was added to your accounts.");
          onClose();
        } catch (cause) {
          fe.fail(cause, "Unable to cancel the invoice");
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
        if (!value && !busy) requestClose();
      }}
    >
      <DialogContent className="invoice-dialog">
        <DialogTitle>
          {existing?.invoice_number ?? (existing ? "Edit draft invoice" : "New customer invoice")}
        </DialogTitle>
        <DialogDescription>
          {readOnly
            ? "A finalised invoice cannot be edited. Record payments against it, or cancel it if it is wrong."
            : "A draft does not affect your accounts. Finalise it when it is ready to send."}
        </DialogDescription>
        {readOnly && existing ? (
          <>
            <div className="invoice-toolbar">
              <InvoiceOutput document={detail!.document} />
              {data.canManage && (
                <Button
                  variant="outline"
                  onClick={() =>
                    onDuplicate({
                      customerId: existing.customer_id,
                      reference: existing.customer_reference,
                      notes: existing.notes,
                      taxMode: existing.tax_mode === "inclusive" ? "inclusive" : "exclusive",
                      lines: existingLines.map((line) => ({
                        description: line.description,
                        revenueAccountId: line.revenue_account_id,
                        quantity: line.quantity,
                        unitPrice: line.unit_price,
                        discountRate: line.discount_rate,
                        taxRateId: line.tax_rate_id ?? "",
                      })),
                    })
                  }
                >
                  <Copy />
                  Duplicate
                </Button>
              )}
            </div>
            <InvoicePaper document={detail!.document} />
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
                    Cancel this invoice
                  </Button>
                ) : (
                  <form onSubmit={submitReverse} className="platform-form" noValidate>
                    <label>
                      Why is this invoice being cancelled?
                      <Input
                        {...fe.field("reason")} aria-label="Reversal reason"
                        required
                        minLength={5}
                        maxLength={500}
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder="For example: wrong customer or wrong amount"
                      />
                    {fe.error("reason")}</label>
                    <div className="form-actions">
                      <Button type="button" variant="outline" onClick={() => setReverseOpen(false)}>
                        Cancel
                      </Button>
                      <Button type="submit" variant="destructive" disabled={busy}>
                        Cancel invoice
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}
            {detail && <ReceiptList detail={detail} />}
            {detail && <div className="row-actions"><AttachmentsButton scope={{ organisationId, legalEntityId }} recordType="invoice" recordId={existing.id} canManage={data.canManage} label="Attached files" /></div>}
            {detail && existing.status === "issued" && (
              <SharePanel
                organisationId={organisationId}
                legalEntityId={legalEntityId}
                detail={detail}
                canManage={data.canManage}
              />
            )}
          </>
        ) : (
          <div className="invoice-edit-form">
            {restoredNotice && (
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
                  {customers.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.name}
                      </option>
                    ))}
                </select>
              {fe.error("customerId")}
                {data.canManage && (
                  <Button type="button" variant="link" className="inline-add" onClick={() => setNewCustomer(true)}>
                    <UserPlus />
                    New customer
                  </Button>
                )}
              </label>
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
                  <option value="exclusive">Before tax (tax added on top)</option>
                  <option value="inclusive">Including tax</option>
                </select>
              </label>
            </div>
            <div className="invoice-lines">
              {lines.map((line, index) => (
                <div className="invoice-line" key={index}>
                  {activeItems.length > 0 && (
                    <label className="invoice-line-item">
                      Product or service
                      <select
                        aria-label={`Line ${index + 1} product or service`}
                        value=""
                        onChange={(event) => {
                          const item = activeItems.find((entry) => entry.id === event.target.value);
                          if (!item) return;
                          updateLine(index, {
                            description: item.description || item.name,
                            unitPrice: item.unit_price,
                            ...(item.income_account_id && revenueAccounts.some((account) => account.id === item.income_account_id)
                              ? { revenueAccountId: item.income_account_id }
                              : {}),
                            taxRateId:
                              item.tax_rate_id && effectiveTaxes.some((tax) => tax.id === item.tax_rate_id)
                                ? item.tax_rate_id
                                : "",
                          });
                        }}
                      >
                        <option value="">Choose a saved item…</option>
                        {activeItems.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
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
                    Income account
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
              <Button type="button" variant="outline" disabled={busy} onClick={requestClose}>
                Cancel
              </Button>
              <Button type="button" variant="outline" onClick={() => setPreview(true)}>
                <Eye />
                Preview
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
                  {busy ? <LoaderCircle className="animate-spin" /> : <Send />}Save & finalise
                </Button>
              )}
            </div>
          </div>
        )}
        {fe.summary}
        {!readOnly && data.canPost && (
          <p className="list-count">
            <Term name="Finalise">What does finalise mean?</Term>
          </p>
        )}
        {newCustomer && (
          <PartyForm
            organisationId={organisationId}
            kind="customer"
            onClose={() => setNewCustomer(false)}
            onSaved={(id) => {
              setNewCustomer(false);
              void refresh().then(() => setCustomerId(id));
            }}
          />
        )}
        <Dialog open={preview} onOpenChange={setPreview}>
          <DialogContent className="invoice-dialog">
            <DialogTitle>Invoice preview</DialogTitle>
            <DialogDescription>This is how your customer will see it once it is finalised.</DialogDescription>
            {preview && <><div className="invoice-toolbar"><InvoiceOutput document={draftDocument()} /></div><InvoicePaper document={draftDocument()} /></>}
          </DialogContent>
        </Dialog>
        <AlertDialog open={leaving} onOpenChange={setLeaving}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
              <AlertDialogDescription>
                This invoice has changes that are not saved as a draft yet.
              </AlertDialogDescription>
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
