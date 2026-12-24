import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BellRing, Download, FileText, LoaderCircle, MessageCircle, Paperclip, Plus, Repeat, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { addDays, formatMoney } from "@/lib/books";
import { whatsappLink, type InvoiceDocument } from "@/lib/books-daily";
import { budgetVariance, expenseSchema, num, quotationSchema, recurringSchema, reminderMessage, reverseAnySchema, rowsOf, sourceLabels, text, withholdingSchema, type Row } from "@/lib/books-advanced";
import { useFormErrors } from "@/hooks/use-form-errors";
import { PostingConfirm } from "./posting-confirm";
import { deliverFile, SearchBox } from "./books-list";
import { ActionDialog, DataList, ReasonDialog, accountOptions, isExpense, isIncome, isMoney, statusTag, useBooksAction, useBooksView, type Account, type Party, type Scope } from "./books-kit";

type Tax = { id: string; code: string; rate: number; active: boolean };
export type Business = { name: string; address: string; phone: string; email: string; tin: string; vatNumber: string; paymentInstructions: string; logo: string };
type FullParty = Party & { email?: string; telephone?: string; tax_id?: string; billing_address?: string };

/** Private files kept with a Books record; only people with Books access can open them. */
export function Attachments({ scope, recordType, recordId, canManage }: { scope: Scope; recordType: string; recordId: string; canManage: boolean }) {
  const list = useBooksView(scope, "attachments", { recordType, recordId });
  const run = useBooksAction(scope);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function add(file: File) {
    if (file.size > 10 * 1024 * 1024) return void toast.error("Choose a file smaller than 10 MB");
    if (!file.type.startsWith("image/") && file.type !== "application/pdf") return void toast.error("Attach a photo or a PDF");
    setBusy(true);
    const path = `${scope.organisationId}/${scope.legalEntityId}/${recordType}/${recordId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, "_").slice(-80)}`;
    try {
      const upload = await supabase.storage.from("books-attachments").upload(path, file, { contentType: file.type });
      if (upload.error) throw new Error("The file could not be uploaded");
      await run("saveAttachment", { recordType, recordId, path, fileName: file.name.slice(0, 200), size: file.size, mime: file.type });
      toast.success("File attached");
    } catch (cause) {
      await supabase.storage.from("books-attachments").remove([path]);
      toast.error(cause instanceof Error ? cause.message : "The file could not be attached");
    } finally {
      setBusy(false);
    }
  }
  async function open(row: Row) {
    const link = await supabase.storage.from("books-attachments").createSignedUrl(text(row, "path"), 120);
    if (link.error || !link.data) return void toast.error("The file could not be opened");
    window.open(link.data.signedUrl, "_blank", "noopener");
  }
  async function remove(row: Row) {
    setBusy(true);
    try {
      await run("saveAttachment", { removeId: text(row, "id") });
      await supabase.storage.from("books-attachments").remove([text(row, "path")]);
      toast.success("File removed");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The file could not be removed");
    } finally {
      setBusy(false);
    }
  }
  const rows = rowsOf(list.data);
  return (
    <div className="attachments">
      {list.isPending ? <p role="status">Loading files…</p> : list.isError ? <p role="alert">{list.error.message}</p> : !rows.length ? <p className="section-note">No files attached.</p> : (
        <ul>
          {rows.map((row) => (
            <li key={text(row, "id")}>
              <Button variant="link" onClick={() => void open(row)}><Paperclip />{text(row, "file_name")}</Button>
              <small>{Math.max(1, Math.round(num(row, "size_bytes") / 1024))} KB</small>
              {canManage && <Button variant="ghost" size="icon" aria-label={`Remove ${text(row, "file_name")}`} disabled={busy} onClick={() => void remove(row)}><Trash2 /></Button>}
            </li>
          ))}
        </ul>
      )}
      {canManage && (
        <>
          <input ref={input} type="file" accept="image/*,application/pdf" className="sr-only" aria-label="Attach a file" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void add(file); }} />
          <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}>{busy ? <LoaderCircle className="animate-spin" /> : <Paperclip />}Attach a photo or PDF</Button>
        </>
      )}
    </div>
  );
}
export function AttachmentsButton(props: { scope: Scope; recordType: string; recordId: string; canManage: boolean; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}><Paperclip />{props.label ?? "Files"}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Attached files</DialogTitle>
          <DialogDescription>Receipts and supporting documents. Only people with Books access can open them.</DialogDescription>
          {open && <Attachments {...props} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Quick expenses paid from cash, bank or mobile money, with an optional receipt photo. */
export function ExpensesPage({ scope, currency, accounts, parties, canManage, canPost, today }: { scope: Scope; currency: string; accounts: Account[]; parties: Party[]; canManage: boolean; canPost: boolean; today: string }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const list = useBooksView(scope, "expenses", { search, offset: page * 50 });
  const tags = useBooksView(scope, "tags", { from: today, to: today });
  const run = useBooksAction(scope);
  const [adding, setAdding] = useState(false);
  const [reversing, setReversing] = useState<Row | null>(null);
  const [files, setFiles] = useState<string | null>(null);
  const pick = (key: string, blank: string) => [["", blank] as const, ...rowsOf(tags.data, key).map((row) => [text(row, "id"), text(row, "name")] as const)];
  return (
    <>
      <div className="list-toolbar">
        <SearchBox label="Search expenses" value={search} onChange={(value) => { setSearch(value); setPage(0); }} />
        {canPost && <div className="list-actions"><Button onClick={() => setAdding(true)}><Plus />Record expense</Button></div>}
      </div>
      <DataList
        query={list}
        rows={rowsOf(list.data)}
        page={page}
        total={num(list.data, "total")}
        onPage={setPage}
        icon={<Wallet />}
        empty={search ? `Nothing matches “${search}”` : "No expenses recorded yet"}
        emptyHint="Record small costs paid straight away, such as transport, airtime or lunch."
        columns={[
          { head: "Date", cell: (row) => text(row, "expense_date") },
          { head: "Expense", cell: (row) => <>{text(row, "description")}<small className="table-secondary">{text(row, "expense_number")}{text(row, "supplier_name") ? ` · ${text(row, "supplier_name")}` : ""}</small></> },
          { head: "Category", cell: (row) => <>{text(row, "account_name")}<small className="table-secondary">Paid from {text(row, "money_account_name")}</small></> },
          { head: "Amount", cell: (row) => formatMoney(num(row, "amount"), currency) },
          { head: "Status", cell: (row) => (text(row, "status") === "reversed" ? statusTag("Reversed", "warn") : statusTag("Recorded", "good")) },
          { head: "Actions", cell: (row) => <span className="row-actions"><Button variant="outline" size="sm" onClick={() => setFiles(text(row, "id"))}><Paperclip />Receipt{num(row, "files") ? ` (${num(row, "files")})` : ""}</Button>{canPost && text(row, "status") === "posted" && <Button variant="ghost" size="sm" onClick={() => setReversing(row)}>Reverse</Button>}</span> },
        ]}
      />
      {adding && (
        <ActionDialog
          title="Record an expense"
          description="For costs already paid. A supplier bill is better when you will pay later."
          fields={[
            { name: "date", label: "Date", type: "date" },
            { name: "amount", label: "Amount", type: "number" },
            { name: "description", label: "What was it for?", placeholder: "Taxi to client meeting" },
            { name: "accountId", label: "Category", type: "select", options: accountOptions(accounts, isExpense, "Choose a category") },
            { name: "moneyAccountId", label: "Paid from", type: "select", options: accountOptions(accounts, isMoney, "Choose an account") },
            { name: "supplierId", label: "Paid to (optional)", type: "select", options: [["", "Nobody in particular"] as const, ...parties.filter((party) => ["supplier", "both"].includes(party.kind)).map((party) => [party.id, party.name] as const)] },
            { name: "branchId", label: "Branch (optional)", type: "select", options: pick("branches", "No branch") },
            { name: "departmentId", label: "Department (optional)", type: "select", options: pick("departments", "No department") },
            { name: "project", label: "Project (optional)" },
          ]}
          initial={{ date: today, amount: "", description: "", accountId: "", moneyAccountId: "", supplierId: "", branchId: "", departmentId: "", project: "", idempotencyKey: crypto.randomUUID() }}
          schema={expenseSchema}
          submitLabel="Continue"
          confirm={(values) => ({ title: "Record this expense?", label: "Record expense", rows: [{ label: "Date", value: String(values["date"]) }, { label: "For", value: String(values["description"]) }, { label: "Amount", value: formatMoney(Number(values["amount"]), currency) }] })}
          onSubmit={async (valid) => { const result = await run("recordExpense", valid); if (typeof result["id"] === "string") setFiles(result["id"]); return "Expense recorded. You can attach the receipt now."; }}
          onClose={() => setAdding(false)}
        />
      )}
      {reversing && (
        <ReasonDialog title={`Reverse ${text(reversing, "expense_number")}?`} description="A reversing entry is added today. The original stays in your records." label="Reverse expense" schema={reverseAnySchema} base={{ type: "expense", id: text(reversing, "id") }} rows={[{ label: "Date", value: today }, { label: "For", value: text(reversing, "description") }, { label: "Amount", value: formatMoney(num(reversing, "amount"), currency) }]} onRun={async (valid) => { await run("reverse", valid); return "Expense reversed"; }} onClose={() => setReversing(null)} />
      )}
      <Dialog open={Boolean(files)} onOpenChange={(open) => !open && setFiles(null)}>
        <DialogContent>
          <DialogTitle>Receipt</DialogTitle>
          <DialogDescription>Attach a photo or PDF of the receipt. Only people with Books access can open it.</DialogDescription>
          {files && <Attachments scope={scope} recordType="expense" recordId={files} canManage={canManage} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

type QuoteLine = { description: string; revenueAccountId: string; quantity: string; unitPrice: string; discountRate: string; taxRateId: string };
const quoteStatus: Record<string, string> = { draft: "Draft", sent: "Sent", accepted: "Accepted", declined: "Declined", converted: "Invoiced" };
/** Quotations that become draft invoices once the customer accepts. */
export function QuotationsPage({ scope, currency, accounts, parties, taxes, vatOn, business, canManage, today, onOpenInvoice }: { scope: Scope; currency: string; accounts: Account[]; parties: FullParty[]; taxes: Tax[]; vatOn: boolean; business: Business; canManage: boolean; today: string; onOpenInvoice: (id: string) => void }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const list = useBooksView(scope, "quotations", { search, offset: page * 50 });
  const run = useBooksAction(scope);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [converting, setConverting] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const rate = (id: string) => taxes.find((tax) => tax.id === id)?.rate ?? 0;
  function toDocument(row: Row): InvoiceDocument {
    const payload = (row["payload"] ?? {}) as Row;
    const party = parties.find((item) => item.id === text(row, "customer_id"));
    const inclusive = text(payload, "taxMode") === "inclusive";
    const lines = rowsOf(payload, "lines").map((line) => {
      const gross = Math.round(num(line, "quantity") * num(line, "unitPrice") * (1 - num(line, "discountRate") / 100) * 100) / 100;
      const percent = rate(text(line, "taxRateId"));
      const net = inclusive ? Math.round((gross / (1 + percent / 100)) * 100) / 100 : gross;
      const tax = inclusive ? Math.round((gross - net) * 100) / 100 : Math.round(net * percent) / 100;
      return { description: text(line, "description"), quantity: num(line, "quantity"), unitPrice: num(line, "unitPrice"), discountRate: num(line, "discountRate"), net, tax, total: net + tax, taxLabel: percent ? `${percent}%` : "" };
    });
    const subtotal = lines.reduce((sum, line) => sum + line.net, 0);
    const tax = lines.reduce((sum, line) => sum + line.tax, 0);
    return {
      business,
      customer: { name: text(row, "party_name"), address: party?.billing_address ?? "", email: party?.email ?? "", telephone: party?.telephone ?? "", tin: party?.tax_id ?? "" },
      invoice: { id: text(row, "id"), number: text(row, "quote_number"), status: "issued", paymentStatus: "unpaid", issueDate: text(row, "quote_date"), dueDate: text(row, "valid_until"), reference: text(payload, "customerReference"), notes: text(payload, "notes"), taxMode: text(payload, "taxMode"), currency, subtotal, discount: 0, tax, total: num(row, "total"), paid: 0 },
      lines,
    };
  }
  async function pdf(row: Row) {
    try {
      const { invoicePdf } = await import("@/lib/invoice-pdf");
      await deliverFile(await invoicePdf(toDocument(row), "quotation"), `${text(row, "quote_number")}.pdf`);
    } catch {
      toast.error("The PDF could not be created");
    }
  }
  async function setStatus(row: Row, status: string) {
    try {
      await run("saveQuotation", { id: text(row, "id"), status });
      toast.success(`Marked as ${quoteStatus[status]?.toLowerCase()}`);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The quotation could not be updated");
    }
  }
  return (
    <>
      <div className="list-toolbar">
        <SearchBox label="Search quotations" value={search} onChange={(value) => { setSearch(value); setPage(0); }} />
        {canManage && <div className="list-actions"><Button onClick={() => setEditing("new")}><Plus />New quotation</Button></div>}
      </div>
      <DataList
        query={list}
        rows={rowsOf(list.data)}
        page={page}
        total={num(list.data, "total")}
        onPage={setPage}
        icon={<FileText />}
        empty={search ? `Nothing matches “${search}”` : "No quotations yet"}
        emptyHint="Send a price to a customer first, then turn it into an invoice when they agree."
        columns={[
          { head: "Number", cell: (row) => text(row, "quote_number") },
          { head: "Customer", cell: (row) => text(row, "party_name") },
          { head: "Date", cell: (row) => <>{text(row, "quote_date")}<small className="table-secondary">Valid until {text(row, "valid_until")}</small></> },
          { head: "Total", cell: (row) => formatMoney(num(row, "total"), currency) },
          { head: "Status", cell: (row) => statusTag(quoteStatus[text(row, "status")] ?? "Draft", text(row, "status") === "accepted" || text(row, "status") === "converted" ? "good" : text(row, "status") === "declined" ? "warn" : "muted") },
          {
            head: "Actions",
            cell: (row) => {
              const status = text(row, "status");
              return (
                <span className="row-actions">
                  <Button variant="outline" size="sm" onClick={() => void pdf(row)}><Download />PDF</Button>
                  {text(row, "telephone") && status !== "converted" && (
                    <Button variant="outline" size="sm" asChild>
                      <a href={whatsappLink(text(row, "telephone"), `Hello ${text(row, "party_name")}, here is quotation ${text(row, "quote_number")} from ${business.name || "us"} for ${formatMoney(num(row, "total"), currency)}, valid until ${text(row, "valid_until")}.`)} target="_blank" rel="noopener noreferrer" onClick={() => status === "draft" && canManage && void setStatus(row, "sent")}><MessageCircle />WhatsApp</a>
                    </Button>
                  )}
                  {canManage && (status === "draft" || status === "sent") && <Button variant="ghost" size="sm" onClick={() => setEditing(row)}>Edit</Button>}
                  {canManage && status === "draft" && <Button variant="ghost" size="sm" onClick={() => void setStatus(row, "sent")}>Mark sent</Button>}
                  {canManage && status === "sent" && <Button variant="ghost" size="sm" onClick={() => void setStatus(row, "accepted")}>Accepted</Button>}
                  {canManage && status === "sent" && <Button variant="ghost" size="sm" onClick={() => void setStatus(row, "declined")}>Declined</Button>}
                  {canManage && status !== "declined" && status !== "converted" && <Button size="sm" onClick={() => setConverting(row)}>Make invoice</Button>}
                  {status === "converted" && text(row, "invoice_id") && <Button variant="link" size="sm" onClick={() => onOpenInvoice(text(row, "invoice_id"))}>Open invoice</Button>}
                </span>
              );
            },
          },
        ]}
      />
      {editing && <QuotationEditor scope={scope} currency={currency} accounts={accounts} parties={parties} taxes={taxes} vatOn={vatOn} today={today} quotation={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {converting && (
        <PostingConfirm
          open
          title="Turn this quotation into an invoice?"
          description="A draft invoice dated today is created with the same lines. You can still edit it before finalising."
          rows={[{ label: "Quotation", value: text(converting, "quote_number") }, { label: "Customer", value: text(converting, "party_name") }, { label: "Total", value: formatMoney(num(converting, "total"), currency) }]}
          confirmLabel="Make invoice"
          busy={busy}
          onCancel={() => setConverting(null)}
          onConfirm={async () => {
            setBusy(true);
            try {
              const result = await run("convertQuotation", { id: text(converting, "id") });
              toast.success("Draft invoice created");
              setConverting(null);
              if (typeof result["invoiceId"] === "string") onOpenInvoice(result["invoiceId"]);
            } catch (cause) {
              toast.error(cause instanceof Error ? cause.message : "The invoice could not be created");
              setConverting(null);
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </>
  );
}
function QuotationEditor({ scope, currency, accounts, parties, taxes, vatOn, today, quotation, onClose }: { scope: Scope; currency: string; accounts: Account[]; parties: Party[]; taxes: Tax[]; vatOn: boolean; today: string; quotation: Row | null; onClose: () => void }) {
  const fe = useFormErrors();
  const run = useBooksAction(scope);
  const saved = (quotation?.["payload"] ?? {}) as Row;
  const income = accounts.filter((account) => account.active && isIncome(account));
  const [busy, setBusy] = useState(false);
  const [head, setHead] = useState({ customerId: text(saved, "customerId"), issueDate: text(saved, "issueDate") || today, dueDate: text(saved, "dueDate") || addDays(today, 14), notes: text(saved, "notes") });
  const empty = (): QuoteLine => ({ description: "", revenueAccountId: income[0]?.id ?? "", quantity: "1", unitPrice: "", discountRate: "0", taxRateId: "" });
  const [lines, setLines] = useState<QuoteLine[]>(() => {
    const rows = rowsOf(saved, "lines");
    return rows.length ? rows.map((line) => ({ description: text(line, "description"), revenueAccountId: text(line, "revenueAccountId"), quantity: String(num(line, "quantity")), unitPrice: String(num(line, "unitPrice")), discountRate: String(num(line, "discountRate")), taxRateId: text(line, "taxRateId") })) : [empty()];
  });
  const change = (index: number, changes: Partial<QuoteLine>) => setLines(lines.map((line, position) => (position === index ? { ...line, ...changes } : line)));
  const total = lines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0) * (1 + (taxes.find((tax) => tax.id === line.taxRateId)?.rate ?? 0) / 100), 0);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const valid = fe.check(quotationSchema, { ...head, customerReference: "", taxMode: "exclusive", lines });
    if (!valid) return;
    setBusy(true);
    try {
      await run("saveQuotation", { ...(quotation ? { id: text(quotation, "id") } : {}), document: valid });
      toast.success("Quotation saved");
      onClose();
    } catch (cause) {
      fe.fail(cause, "The quotation could not be saved");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogTitle>{quotation ? `Edit ${text(quotation, "quote_number")}` : "New quotation"}</DialogTitle>
        <DialogDescription>A quotation does not change your accounts. It becomes an invoice only when you choose “Make invoice”.</DialogDescription>
        <form className="platform-form" noValidate onSubmit={submit}>
          <div className="books-form-grid">
            <label>
              Customer
              <select aria-label="Customer" {...fe.field("customerId")} value={head.customerId} onChange={(event) => setHead({ ...head, customerId: event.target.value })}>
                <option value="">Select customer</option>
                {parties.filter((party) => ["customer", "both"].includes(party.kind)).map((party) => <option key={party.id} value={party.id}>{party.name}</option>)}
              </select>
              {fe.error("customerId")}
            </label>
            <label>
              Quotation date
              <Input type="date" aria-label="Quotation date" {...fe.field("issueDate")} value={head.issueDate} onChange={(event) => setHead({ ...head, issueDate: event.target.value })} />
              {fe.error("issueDate")}
            </label>
            <label>
              Valid until
              <Input type="date" aria-label="Valid until" {...fe.field("dueDate")} value={head.dueDate} onChange={(event) => setHead({ ...head, dueDate: event.target.value })} />
              {fe.error("dueDate")}
            </label>
          </div>
          <ul className="journal-lines quote-lines">
            {lines.map((line, index) => (
              <li key={index}>
                <label>
                  Description
                  <Input aria-label={`Description, line ${index + 1}`} maxLength={300} {...fe.field(`lines.${index}.description`)} value={line.description} onChange={(event) => change(index, { description: event.target.value })} />
                  {fe.error(`lines.${index}.description`)}
                </label>
                <label>
                  Quantity
                  <Input aria-label={`Quantity, line ${index + 1}`} type="number" min="0" step="0.01" inputMode="decimal" {...fe.field(`lines.${index}.quantity`)} value={line.quantity} onChange={(event) => change(index, { quantity: event.target.value })} />
                  {fe.error(`lines.${index}.quantity`)}
                </label>
                <label>
                  Price
                  <Input aria-label={`Price, line ${index + 1}`} type="number" min="0" step="0.01" inputMode="decimal" {...fe.field(`lines.${index}.unitPrice`)} value={line.unitPrice} onChange={(event) => change(index, { unitPrice: event.target.value })} />
                  {fe.error(`lines.${index}.unitPrice`)}
                </label>
                <label>
                  Income account
                  <select aria-label={`Income account, line ${index + 1}`} {...fe.field(`lines.${index}.revenueAccountId`)} value={line.revenueAccountId} onChange={(event) => change(index, { revenueAccountId: event.target.value })}>
                    <option value="">Choose an account</option>
                    {income.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
                  </select>
                  {fe.error(`lines.${index}.revenueAccountId`)}
                </label>
                {vatOn && (
                  <label>
                    VAT
                    <select aria-label={`VAT, line ${index + 1}`} value={line.taxRateId} onChange={(event) => change(index, { taxRateId: event.target.value })}>
                      <option value="">No VAT</option>
                      {taxes.filter((tax) => tax.active).map((tax) => <option key={tax.id} value={tax.id}>{tax.code} · {tax.rate}%</option>)}
                    </select>
                  </label>
                )}
                {lines.length > 1 && <Button type="button" variant="ghost" size="icon" aria-label={`Remove line ${index + 1}`} onClick={() => setLines(lines.filter((_, position) => position !== index))}><Trash2 /></Button>}
              </li>
            ))}
          </ul>
          <div className="journal-foot">
            <Button type="button" variant="outline" onClick={() => setLines([...lines, empty()])}><Plus />Add line</Button>
            <span>Total <strong>{formatMoney(total, currency)}</strong></span>
          </div>
          <label>
            Notes shown on the quotation
            <textarea aria-label="Notes" rows={2} maxLength={2000} value={head.notes} onChange={(event) => setHead({ ...head, notes: event.target.value })} />
          </label>
          {fe.summary}
          <div className="form-actions">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : null}Save quotation</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const frequencyLabels: Record<string, string> = { weekly: "Every week", monthly: "Every month", quarterly: "Every 3 months", yearly: "Every year" };
/** Repeating invoices and bills: a draft is created on each due date when Books is opened. */
export function RecurringPage({ scope, currency, canManage, today }: { scope: Scope; currency: string; canManage: boolean; today: string }) {
  const list = useBooksView(scope, "recurring");
  const run = useBooksAction(scope);
  const [adding, setAdding] = useState<"invoice" | "bill" | null>(null);
  const sources = useQuery({
    queryKey: ["organisation", scope.organisationId, "books", scope.legalEntityId, "recurring-sources", adding],
    enabled: Boolean(adding),
    queryFn: async () => {
      if (adding === "invoice") {
        const result = await supabase.from("invoices").select("id,invoice_number,total,issue_date").eq("organisation_id", scope.organisationId).eq("legal_entity_id", scope.legalEntityId).neq("status", "void").order("created_at", { ascending: false }).limit(200);
        if (result.error) throw new Error("Invoices could not be loaded");
        return result.data.map((row) => [row.id, `${row.invoice_number ?? "Draft"} · ${row.issue_date} · ${formatMoney(row.total, currency)}`] as const);
      }
      const result = await supabase.from("supplier_bills").select("id,bill_number,total,issue_date").eq("organisation_id", scope.organisationId).eq("legal_entity_id", scope.legalEntityId).neq("status", "void").order("created_at", { ascending: false }).limit(200);
      if (result.error) throw new Error("Bills could not be loaded");
      return result.data.map((row) => [row.id, `${row.bill_number} · ${row.issue_date} · ${formatMoney(row.total, currency)}`] as const);
    },
  });
  async function toggle(row: Row) {
    try {
      await run("saveRecurring", { id: text(row, "id"), active: row["active"] !== true });
      toast.success(row["active"] === true ? "Schedule paused" : "Schedule resumed");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The schedule could not be changed");
    }
  }
  return (
    <>
      <div className="list-toolbar">
        <p className="section-note">Drafts are created when someone who manages Books opens it on or after the next date. Nothing is finalised or sent by itself.</p>
        {canManage && (
          <div className="list-actions">
            <Button variant="outline" onClick={() => setAdding("bill")}><Plus />Repeat a bill</Button>
            <Button onClick={() => setAdding("invoice")}><Plus />Repeat an invoice</Button>
          </div>
        )}
      </div>
      <DataList
        query={list}
        rows={rowsOf(list.data)}
        icon={<Repeat />}
        empty="Nothing repeats yet"
        emptyHint="Choose an existing invoice or bill, such as monthly rent or a retainer, and how often it repeats."
        columns={[
          { head: "Name", cell: (row) => <>{text(row, "name")}<small className="table-secondary">{text(row, "kind") === "invoice" ? "Invoice" : "Bill"} · {text(row, "party_name")}</small></> },
          { head: "Repeats", cell: (row) => frequencyLabels[text(row, "frequency")] },
          { head: "Next date", cell: (row) => <>{text(row, "next_date")}{text(row, "end_date") && <small className="table-secondary">Ends {text(row, "end_date")}</small>}</> },
          { head: "Amount", cell: (row) => formatMoney(num(row, "total"), currency) },
          { head: "Status", cell: (row) => <>{row["active"] === true ? statusTag("Active", "good") : statusTag("Paused")}{text(row, "last_error") && <small className="table-secondary form-error">Last attempt failed: {text(row, "last_error")}</small>}</> },
          { head: "Actions", cell: (row) => (canManage ? <Button variant="outline" size="sm" onClick={() => void toggle(row)}>{row["active"] === true ? "Pause" : "Resume"}</Button> : null) },
        ]}
      />
      {adding && (sources.isPending ? null : (
        <ActionDialog
          title={adding === "invoice" ? "Repeat an invoice" : "Repeat a bill"}
          description="A draft copy with the same lines is created on each date. You review and finalise each one."
          fields={[
            { name: "sourceId", label: adding === "invoice" ? "Invoice to copy" : "Bill to copy", type: "select", options: [["", sources.data?.length ? "Choose one" : "Nothing to copy yet"] as const, ...(sources.data ?? [])] },
            { name: "name", label: "Name", placeholder: "Monthly retainer" },
            { name: "frequency", label: "Repeats", type: "select", options: Object.entries(frequencyLabels) as [string, string][] },
            { name: "nextDate", label: "Next date", type: "date" },
            { name: "endDate", label: "End date (optional)", type: "date" },
          ]}
          initial={{ kind: adding, sourceId: "", name: "", frequency: "monthly", nextDate: today, endDate: "" }}
          schema={recurringSchema}
          submitLabel="Save schedule"
          onSubmit={async (valid) => { await run("saveRecurring", valid); return "Schedule saved"; }}
          onClose={() => setAdding(null)}
        />
      ))}
    </>
  );
}

/** Overdue invoices with a prefilled WhatsApp reminder; each reminder is logged. */
export function RemindersPage({ scope, businessName, canManage, onOpenInvoice }: { scope: Scope; businessName: string; canManage: boolean; onOpenInvoice: (id: string) => void }) {
  const list = useBooksView(scope, "reminders");
  const run = useBooksAction(scope);
  return (
    <>
      <p className="section-note">Reminders open WhatsApp with a message you can edit before sending. Email reminders stay off until a sender domain is verified.</p>
      <DataList
        query={list}
        rows={rowsOf(list.data)}
        icon={<BellRing />}
        empty="Nothing is overdue"
        emptyHint="Invoices appear here the day after their due date if they are not fully paid."
        columns={[
          { head: "Invoice", cell: (row) => <Button variant="link" onClick={() => onOpenInvoice(text(row, "id"))}>{text(row, "invoice_number")}</Button> },
          { head: "Customer", cell: (row) => <>{text(row, "party_name")}<small className="table-secondary">{text(row, "telephone") || "No phone number saved"}</small></> },
          { head: "Due", cell: (row) => <>{text(row, "due_date")}<small className="table-secondary">{num(row, "days_overdue")} days overdue</small></> },
          { head: "Still to pay", cell: (row) => formatMoney(num(row, "outstanding"), text(row, "currency")) },
          { head: "Reminders", cell: (row) => (num(row, "reminders") ? <>{num(row, "reminders")} sent<small className="table-secondary">Last {text(row, "last_reminder").slice(0, 10)}</small></> : "None yet") },
          {
            head: "Actions",
            cell: (row) =>
              canManage && text(row, "telephone") ? (
                <Button variant="outline" size="sm" asChild>
                  <a
                    href={whatsappLink(text(row, "telephone"), reminderMessage(businessName, text(row, "invoice_number"), formatMoney(num(row, "outstanding"), text(row, "currency")), text(row, "due_date"), num(row, "days_overdue")))}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => void run("logReminder", { invoiceId: text(row, "id") }).catch(() => toast.error("The reminder could not be logged"))}
                  >
                    <MessageCircle />
                    Remind on WhatsApp
                  </a>
                </Button>
              ) : null,
          },
        ]}
      />
    </>
  );
}

/** VAT summary from finalised entries, and withholding tax certificates. */
export function TaxPage({ scope, currency, from, to, canPost, today }: { scope: Scope; currency: string; from: string; to: string; canPost: boolean; today: string }) {
  const view = useBooksView(scope, "tax", { from, to });
  const run = useBooksAction(scope);
  const [adding, setAdding] = useState<"customer" | "supplier" | null>(null);
  const docs = useBooksView(scope, "open_documents", { side: adding ?? "customer" }, Boolean(adding));
  const money = (key: string) => formatMoney(num(view.data, key), currency);
  const net = num(view.data, "outputVat") - num(view.data, "inputVat");
  return (
    <>
      <p className="section-note">Figures for {from} to {to}, from finalised entries only. Have a qualified accountant check them before filing a return. Books does not file returns or connect to EFRIS.</p>
      <div className="books-metrics">
        {[
          ["VAT charged on sales", money("outputVat"), `On sales of ${money("taxableSales")}`],
          ["VAT paid on purchases", money("inputVat"), `On purchases of ${money("taxablePurchases")}`],
          [net >= 0 ? "VAT to pay" : "VAT to claim back", formatMoney(Math.abs(net), currency), view.data?.["vatOn"] === true ? "Charged minus paid" : "VAT is switched off"],
          ["Withheld by customers", money("whtByCustomers"), "Tax credit you can claim"],
          ["Withheld from suppliers", money("whtFromSuppliers"), "To pay to the tax authority"],
        ].map(([label, value, detail]) => (
          <article className="books-metric" key={label}>
            <span>{label}</span>
            <strong>{view.isPending ? "…" : value}</strong>
            <small>{detail}</small>
          </article>
        ))}
      </div>
      <section className="report-section">
        <div className="section-title">
          <h2>Withholding tax records</h2>
          {canPost && (
            <div className="list-actions">
              <Button variant="outline" onClick={() => setAdding("supplier")}><Plus />We withheld from a supplier</Button>
              <Button onClick={() => setAdding("customer")}><Plus />A customer withheld from us</Button>
            </div>
          )}
        </div>
        <DataList
          query={view}
          rows={rowsOf(view.data, "records")}
          empty="No withholding tax in this period"
          emptyHint="Record tax a customer held back from a payment, or tax you held back from a supplier."
          columns={[
            { head: "Date", cell: (row) => text(row, "record_date") },
            { head: "Who", cell: (row) => <>{text(row, "party_name")}<small className="table-secondary">{text(row, "direction") === "customer" ? "Withheld by customer" : "Withheld from supplier"}</small></> },
            { head: "Document", cell: (row) => text(row, "document") },
            { head: "Rate", cell: (row) => `${num(row, "rate")}%` },
            { head: "Amount", cell: (row) => formatMoney(num(row, "amount"), currency) },
            { head: "Certificate", cell: (row) => text(row, "certificate_number") || "—" },
          ]}
        />
      </section>
      {adding && !docs.isPending && (
        <ActionDialog
          title={adding === "customer" ? "Tax withheld by a customer" : "Tax withheld from a supplier"}
          description={adding === "customer" ? "The invoice is reduced by this amount and it is kept as a tax credit." : "The bill is reduced by this amount and it is kept as tax you owe."}
          fields={[
            { name: "documentId", label: adding === "customer" ? "Invoice" : "Bill", type: "select", options: [["", rowsOf(docs.data).length ? "Choose one" : "Nothing unpaid"] as const, ...rowsOf(docs.data).map((row) => [text(row, "id"), `${text(row, "number")} · ${text(row, "party_name")} · ${formatMoney(num(row, "outstanding"), currency)} unpaid`] as const)] },
            { name: "date", label: "Date", type: "date" },
            { name: "rate", label: "Rate %", type: "number" },
            { name: "amount", label: "Amount withheld", type: "number" },
            { name: "certificate", label: "Certificate number (optional)" },
          ]}
          initial={{ direction: adding, documentId: "", date: today, rate: "6", amount: "", certificate: "", idempotencyKey: crypto.randomUUID() }}
          schema={withholdingSchema}
          submitLabel="Continue"
          confirm={(values) => ({ title: "Record this withholding tax?", label: "Record", rows: [{ label: "Date", value: String(values["date"]) }, { label: "Document", value: text(rowsOf(docs.data).find((row) => row["id"] === values["documentId"]), "number") }, { label: "Amount", value: formatMoney(Number(values["amount"]), currency) }] })}
          onSubmit={async (valid) => { await run("recordWithholding", valid); return "Withholding tax recorded"; }}
          onClose={() => setAdding(null)}
        />
      )}
    </>
  );
}

/** Yearly budget per income and expense account, compared with what actually happened. */
export function BudgetsPage({ scope, currency, years, canManage }: { scope: Scope; currency: string; years: { id: string; name: string }[]; canManage: boolean }) {
  const [yearId, setYearId] = useState("");
  const view = useBooksView(scope, "budgets", yearId ? { yearId } : {});
  const run = useBooksAction(scope);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const rows = rowsOf(view.data);
  useEffect(() => setDraft({}), [view.data]);
  const changed = Object.keys(draft).length > 0;
  async function save() {
    setBusy(true);
    try {
      await run("saveBudget", { yearId: text(view.data, "yearId"), lines: Object.entries(draft).map(([accountId, amount]) => ({ accountId, amount: amount || "0" })) });
      toast.success("Budget saved");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The budget could not be saved");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="list-toolbar">
        <label className="list-select">
          <span>Financial year</span>
          <select aria-label="Financial year" value={yearId || text(view.data, "yearId")} onChange={(event) => setYearId(event.target.value)}>
            {years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}
          </select>
        </label>
        {canManage && <div className="list-actions"><Button disabled={!changed || busy} onClick={() => void save()}>{busy ? <LoaderCircle className="animate-spin" /> : null}Save budget</Button></div>}
      </div>
      <DataList
        query={view}
        rows={rows}
        empty="No income or expense accounts"
        emptyHint="Add accounts in the chart of accounts first."
        columns={[
          { head: "Account", cell: (row) => <>{text(row, "name")}<small className="table-secondary">{text(row, "code")} · {["revenue", "other_income"].includes(text(row, "account_type")) ? "Income" : "Cost"}</small></> },
          { head: "Budget for the year", cell: (row) => (canManage ? <Input aria-label={`Budget for ${text(row, "name")}`} type="number" min="0" step="0.01" inputMode="decimal" className="budget-input" value={draft[text(row, "id")] ?? (num(row, "budget") ? String(num(row, "budget")) : "")} onChange={(event) => setDraft({ ...draft, [text(row, "id")]: event.target.value })} /> : formatMoney(num(row, "budget"), currency)) },
          { head: "Actual so far", cell: (row) => formatMoney(num(row, "actual"), currency) },
          { head: "Difference", cell: (row) => { if (!num(row, "budget")) return "—"; const result = budgetVariance(text(row, "account_type"), num(row, "budget"), num(row, "actual")); return <>{statusTag(`${result.difference >= 0 ? "+" : "−"}${formatMoney(Math.abs(result.difference), currency)}`, result.favourable ? "good" : "warn")}<small className="table-secondary">{result.used}% of budget</small></>; } },
        ]}
      />
    </>
  );
}

/** Drill-down: the full entry behind a ledger line or report figure, with its source and tags. */
export function JournalDetail({ scope, currency, lookup, canManage, onClose, onOpenSource }: { scope: Scope; currency: string; lookup: { journalId?: string; lineId?: string }; canManage: boolean; onClose: () => void; onOpenSource: (type: string, id: string) => void }) {
  const [current, setCurrent] = useState(lookup);
  const view = useBooksView(scope, "journal", current as Record<string, string>);
  const run = useBooksAction(scope);
  const data = view.data;
  const tags = (data?.["tags"] ?? {}) as Row;
  const [tagForm, setTagForm] = useState<{ branchId: string; departmentId: string; project: string } | null>(null);
  useEffect(() => setTagForm(null), [data]);
  const form = tagForm ?? { branchId: text(tags, "branchId"), departmentId: text(tags, "departmentId"), project: text(tags, "project") };
  const reversedBy = data?.["reversedBy"] as Row | null | undefined;
  const source = text(data, "sourceType");
  const openable = ["invoice", "invoice_reversal", "supplier_bill"].includes(source);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogTitle>Entry {text(data, "reference")}</DialogTitle>
        <DialogDescription>{view.isPending ? "Loading…" : view.isError ? view.error.message : `${text(data, "date")} · ${sourceLabels[source] ?? source} · ${text(data, "memo")}`}</DialogDescription>
        {data && (
          <>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead><tr><th>Account</th><th>Debit</th><th>Credit</th></tr></thead>
                <tbody>
                  {rowsOf(data, "lines").map((line) => (
                    <tr key={text(line, "id")}>
                      <td>{text(line, "code")} · {text(line, "account")}<small className="table-secondary">{text(line, "description")}</small></td>
                      <td>{num(line, "debit") ? formatMoney(num(line, "debit"), currency) : ""}</td>
                      <td>{num(line, "credit") ? formatMoney(num(line, "credit"), currency) : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="section-note">Finalised by {text(data, "postedBy") || "a team member"} on {text(data, "postedAt").slice(0, 10)}.{text(tags, "party") ? ` For ${text(tags, "party")}.` : ""}</p>
            <div className="row-actions">
              {openable && <Button variant="outline" size="sm" onClick={() => onOpenSource(source, text(data, "sourceId"))}>Open the {source === "supplier_bill" ? "bill" : "invoice"}</Button>}
              {reversedBy && <Button variant="outline" size="sm" onClick={() => setCurrent({ journalId: text(reversedBy, "journalId") })}>Reversed on {text(reversedBy, "at").slice(0, 10)}: {text(reversedBy, "reason")}</Button>}
              {text(data, "reverses") && <Button variant="outline" size="sm" onClick={() => setCurrent({ journalId: text(data, "reverses") })}>See the entry this reverses</Button>}
            </div>
            <form
              className="platform-form"
              onSubmit={async (event) => {
                event.preventDefault();
                try {
                  await run("tagJournal", { journalId: text(data, "id"), ...form });
                  toast.success("Tags saved");
                } catch (cause) {
                  toast.error(cause instanceof Error ? cause.message : "Tags could not be saved");
                }
              }}
            >
              <div className="books-form-grid">
                <label>
                  Branch
                  <select aria-label="Branch" disabled={!canManage} value={form.branchId} onChange={(event) => setTagForm({ ...form, branchId: event.target.value })}>
                    <option value="">No branch</option>
                    {rowsOf(data, "branches").map((row) => <option key={text(row, "id")} value={text(row, "id")}>{text(row, "name")}</option>)}
                  </select>
                </label>
                <label>
                  Department
                  <select aria-label="Department" disabled={!canManage} value={form.departmentId} onChange={(event) => setTagForm({ ...form, departmentId: event.target.value })}>
                    <option value="">No department</option>
                    {rowsOf(data, "departments").map((row) => <option key={text(row, "id")} value={text(row, "id")}>{text(row, "name")}</option>)}
                  </select>
                </label>
                <label className="kit-wide">
                  Project
                  <Input aria-label="Project" maxLength={80} disabled={!canManage} value={form.project} onChange={(event) => setTagForm({ ...form, project: event.target.value })} />
                </label>
              </div>
              {canManage && <div className="form-actions"><Button type="submit" variant="outline" disabled={!tagForm}>Save tags</Button></div>}
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Income and costs for entries tagged with a branch, department or project. */
export function TagReportPage({ scope, currency, from, to }: { scope: Scope; currency: string; from: string; to: string }) {
  const [filter, setFilter] = useState({ branchId: "", departmentId: "", project: "" });
  const view = useBooksView(scope, "tags", { from, to, ...filter });
  const rows = rowsOf(view.data);
  const income = rows.filter((row) => ["revenue", "other_income"].includes(text(row, "account_type"))).reduce((sum, row) => sum + num(row, "amount"), 0);
  const costs = rows.filter((row) => !["revenue", "other_income"].includes(text(row, "account_type"))).reduce((sum, row) => sum + num(row, "amount"), 0);
  const options = (key: string, blank: string) => [["", blank] as const, ...rowsOf(view.data, key).map((row) => [text(row, "id"), text(row, "name")] as const)];
  const projects = Array.isArray(view.data?.["projects"]) ? (view.data["projects"].filter((item) => typeof item === "string") as string[]) : [];
  return (
    <>
      <p className="section-note">Only entries you have tagged are counted, for {from} to {to}. Tag an entry by opening it from the ledger, or when recording an expense.</p>
      <div className="list-toolbar">
        {([["branchId", "Branch", options("branches", "All branches")], ["departmentId", "Department", options("departments", "All departments")], ["project", "Project", [["", "All projects"] as const, ...projects.map((name) => [name, name] as const)]]] as const).map(([key, label, list]) => (
          <label className="list-select" key={key}>
            <span>{label}</span>
            <select aria-label={label} value={filter[key]} onChange={(event) => setFilter({ ...filter, [key]: event.target.value })}>
              {list.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        ))}
      </div>
      <DataList
        query={view}
        rows={rows}
        empty="No tagged entries in this period"
        emptyHint="Tags let you see profit for one branch, department or project."
        columns={[
          { head: "Account", cell: (row) => `${text(row, "code")} · ${text(row, "name")}` },
          { head: "Kind", cell: (row) => (["revenue", "other_income"].includes(text(row, "account_type")) ? "Income" : "Cost") },
          { head: "Amount", cell: (row) => formatMoney(num(row, "amount"), currency) },
        ]}
      />
      {rows.length > 0 && <p className="allocation-total">Income {formatMoney(income, currency)} · Costs {formatMoney(costs, currency)} · <strong>Profit {formatMoney(income - costs, currency)}</strong></p>}
    </>
  );
}
