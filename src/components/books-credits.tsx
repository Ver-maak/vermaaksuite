import { useState } from "react";
import { HandCoins, LoaderCircle, Plus, ReceiptText, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/books";
import { allocationSchema, applyCreditSchema, creditKindLabels, creditSchema, num, refundSchema, reverseAnySchema, rowsOf, spreadPayment, text, type Row } from "@/lib/books-advanced";
import { useFormErrors } from "@/hooks/use-form-errors";
import { PostingConfirm } from "./posting-confirm";
import { SearchBox } from "./books-list";
import { ActionDialog, DataList, ReasonDialog, accountOptions, isExpense, isIncome, isMoney, statusTag, useBooksAction, useBooksView, type Account, type Party, type Scope } from "./books-kit";

type Tax = { id: string; code: string; rate: number; active: boolean };
type Props = { scope: Scope; side: "customer" | "supplier"; currency: string; accounts: Account[]; parties: Party[]; taxes: Tax[]; vatOn: boolean; canPost: boolean; today: string };

function OpenDocSelect({ scope, side, partyId, value, onChange, currency, optional }: { scope: Scope; side: "customer" | "supplier"; partyId: string; value: string; onChange: (id: string, outstanding: number) => void; currency: string; optional?: boolean }) {
  const docs = useBooksView(scope, "open_documents", { side, partyId }, Boolean(partyId));
  const rows = rowsOf(docs.data);
  const noun = side === "customer" ? "invoice" : "bill";
  return (
    <label className="kit-wide">
      {optional ? `Use it on an unpaid ${noun} (optional)` : `Unpaid ${noun}`}
      <select aria-label={`Unpaid ${noun}`} data-field="documentId" value={value} disabled={!partyId || docs.isPending} onChange={(event) => onChange(event.target.value, num(rows.find((row) => row["id"] === event.target.value), "outstanding"))}>
        <option value="">{!partyId ? `Choose the ${side} first` : docs.isPending ? "Loading…" : rows.length ? (optional ? "Keep it unused for now" : `Choose the ${noun}`) : `No unpaid ${noun}s`}</option>
        {rows.map((row) => (
          <option key={text(row, "id")} value={text(row, "id")}>
            {text(row, "number")} · {formatMoney(num(row, "outstanding"), currency)} unpaid
          </option>
        ))}
      </select>
    </label>
  );
}

/** Credit notes, supplier credits, advances, refunds, shared payments and payment reversals. */
export function CreditsPage({ scope, side, currency, accounts, parties, taxes, vatOn, canPost, today }: Props) {
  const customer = side === "customer";
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [payPage, setPayPage] = useState(0);
  const credits = useBooksView(scope, "credits", { side, search, offset: page * 50 });
  const payments = useBooksView(scope, "payments", { side, search, offset: payPage * 50 });
  const run = useBooksAction(scope);
  const [dialog, setDialog] = useState<{ kind: "credit" | "advance" | "multi" } | { kind: "apply" | "refund" | "cancel"; row: Row } | { kind: "reverse"; row: Row } | null>(null);
  const people = parties.filter((party) => [side, "both"].includes(party.kind));
  const partyOptions = [["", `Choose the ${side}`] as const, ...people.map((party) => [party.id, party.name] as const)];
  const partyName = (id: string) => people.find((party) => party.id === id)?.name ?? "";
  const money = (value: number) => formatMoney(value, currency);
  const key = () => crypto.randomUUID();
  const noun = customer ? "invoice" : "bill";
  return (
    <>
      <div className="list-toolbar">
        <SearchBox label={`Search ${customer ? "credits and payments received" : "credits and payments made"}`} value={search} onChange={(value) => { setSearch(value); setPage(0); setPayPage(0); }} />
        {canPost && (
          <div className="list-actions">
            <Button variant="outline" onClick={() => setDialog({ kind: "multi" })}>
              <HandCoins />
              {customer ? "Payment for several invoices" : "Pay several bills"}
            </Button>
            <Button variant="outline" onClick={() => setDialog({ kind: "advance" })}>
              <Plus />
              {customer ? "Advance received" : "Advance paid"}
            </Button>
            <Button onClick={() => setDialog({ kind: "credit" })}>
              <Plus />
              {customer ? "New credit note" : "New supplier credit"}
            </Button>
          </div>
        )}
      </div>
      <section className="report-section">
        <div className="section-title">
          <h2>{customer ? "Credit notes and advances" : "Supplier credits and advances"}</h2>
        </div>
        <DataList
          query={credits}
          rows={rowsOf(credits.data)}
          page={page}
          total={num(credits.data, "total")}
          onPage={setPage}
          icon={<ReceiptText />}
          empty={search ? `Nothing matches “${search}”` : "Nothing recorded yet"}
          emptyHint={customer ? "A credit note reduces what a customer owes. An advance is money received before an invoice." : "A supplier credit reduces what you owe. An advance is money paid before a bill."}
          columns={[
            { head: "Number", cell: (row) => <>{text(row, "credit_number")}<small className="table-secondary">{creditKindLabels[text(row, "kind")]}</small></> },
            { head: "Date", cell: (row) => text(row, "credit_date") },
            { head: customer ? "Customer" : "Supplier", cell: (row) => <>{text(row, "party_name")}{text(row, "reason") && <small className="table-secondary">{text(row, "reason")}</small>}</> },
            { head: "Total", cell: (row) => money(num(row, "total")) },
            { head: "Not yet used", cell: (row) => (text(row, "status") === "void" ? statusTag("Cancelled") : money(num(row, "remaining"))) },
            {
              head: "Actions",
              cell: (row) =>
                canPost && text(row, "status") === "posted" && num(row, "remaining") > 0 ? (
                  <span className="row-actions">
                    <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "apply", row })}>Use on {noun}</Button>
                    <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "refund", row })}>Refund</Button>
                    {num(row, "amount_applied") === 0 && num(row, "amount_refunded") === 0 && (
                      <Button variant="ghost" size="sm" onClick={() => setDialog({ kind: "cancel", row })}>Cancel</Button>
                    )}
                  </span>
                ) : null,
            },
          ]}
        />
      </section>
      <section className="report-section">
        <div className="section-title">
          <h2>{customer ? "Payments received" : "Payments made"}</h2>
        </div>
        <DataList
          query={payments}
          rows={rowsOf(payments.data)}
          page={payPage}
          total={num(payments.data, "total")}
          onPage={setPayPage}
          icon={<HandCoins />}
          empty={search ? `Nothing matches “${search}”` : "No payments yet"}
          emptyHint={`Payments recorded on ${noun}s appear here and can be reversed if they were entered by mistake.`}
          columns={[
            { head: "Number", cell: (row) => text(row, "number") },
            { head: "Date", cell: (row) => text(row, "payment_date") },
            { head: customer ? "Customer" : "Supplier", cell: (row) => <>{text(row, "party_name")}<small className="table-secondary">{text(row, "documents")}</small></> },
            { head: "Amount", cell: (row) => money(num(row, "amount")) },
            { head: "Status", cell: (row) => (text(row, "reversed_at") ? statusTag("Reversed", "warn") : statusTag("Recorded", "good")) },
            { head: "Actions", cell: (row) => (canPost && !text(row, "reversed_at") ? <Button variant="ghost" size="sm" onClick={() => setDialog({ kind: "reverse", row })}><Undo2 />Reverse</Button> : null) },
          ]}
        />
      </section>
      {dialog?.kind === "credit" && (
        <ActionDialog
          title={customer ? "New credit note" : "New supplier credit"}
          description={customer ? "Reduces what the customer owes, for example for returned goods or an overcharge." : "Reduces what you owe the supplier, for example for returned goods."}
          fields={[
            { name: "partyId", label: customer ? "Customer" : "Supplier", type: "select", options: partyOptions },
            { name: "date", label: "Date", type: "date" },
            { name: "accountId", label: customer ? "Income account to reduce" : "Expense account to reduce", type: "select", options: accountOptions(accounts, customer ? isIncome : isExpense, "Choose an account") },
            { name: "amount", label: vatOn ? "Amount before VAT" : "Amount", type: "number" },
            ...(vatOn ? [{ name: "taxRateId", label: "VAT", type: "select" as const, options: [["", "No VAT"] as const, ...taxes.filter((tax) => tax.active).map((tax) => [tax.id, `${tax.code} · ${tax.rate}%`] as const)] }] : []),
            { name: "reason", label: "Reason", type: "textarea" },
          ]}
          initial={{ kind: customer ? "customer_credit" : "supplier_credit", partyId: "", date: today, accountId: "", amount: "", taxRateId: "", reason: "", documentId: "", idempotencyKey: key() }}
          schema={creditSchema}
          submitLabel="Continue"
          confirm={(values) => ({ title: customer ? "Finalise this credit note?" : "Finalise this supplier credit?", label: "Finalise", rows: [{ label: "Date", value: String(values["date"]) }, { label: customer ? "Customer" : "Supplier", value: partyName(String(values["partyId"])) }, { label: vatOn ? "Amount before VAT" : "Amount", value: money(Number(values["amount"])) }] })}
          onSubmit={async (valid) => { await run("postCredit", valid); return "Credit recorded"; }}
          onClose={() => setDialog(null)}
        >
          {(values, set) => <OpenDocSelect scope={scope} side={side} partyId={String(values["partyId"])} value={String(values["documentId"])} onChange={(documentId) => set({ documentId })} currency={currency} optional />}
        </ActionDialog>
      )}
      {dialog?.kind === "advance" && (
        <ActionDialog
          title={customer ? "Advance received" : "Advance paid"}
          description={customer ? "Money a customer paid before you invoiced them. Use it on an invoice later, or refund it." : "Money you paid a supplier before their bill. Use it on a bill later."}
          fields={[
            { name: "partyId", label: customer ? "Customer" : "Supplier", type: "select", options: partyOptions },
            { name: "date", label: "Date", type: "date" },
            { name: "accountId", label: customer ? "Account the money went into" : "Account it was paid from", type: "select", options: accountOptions(accounts, isMoney, "Choose an account") },
            { name: "amount", label: "Amount", type: "number" },
            { name: "reason", label: "Note", type: "textarea" },
          ]}
          initial={{ kind: customer ? "customer_advance" : "supplier_advance", partyId: "", date: today, accountId: "", amount: "", taxRateId: "", reason: "", documentId: "", idempotencyKey: key() }}
          schema={creditSchema}
          submitLabel="Continue"
          confirm={(values) => ({ title: "Record this advance?", label: "Record advance", rows: [{ label: "Date", value: String(values["date"]) }, { label: customer ? "Customer" : "Supplier", value: partyName(String(values["partyId"])) }, { label: "Amount", value: money(Number(values["amount"])) }] })}
          onSubmit={async (valid) => { await run("postCredit", valid); return "Advance recorded"; }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "apply" && (
        <ActionDialog
          title={`Use ${text(dialog.row, "credit_number")} on ${customer ? "an invoice" : "a bill"}`}
          description={`${money(num(dialog.row, "remaining"))} is available for ${text(dialog.row, "party_name")}.`}
          fields={[{ name: "amount", label: "Amount to use", type: "number" }, { name: "date", label: "Date", type: "date" }]}
          initial={{ creditId: text(dialog.row, "id"), documentId: "", amount: num(dialog.row, "remaining"), date: today }}
          schema={applyCreditSchema}
          submitLabel="Continue"
          confirm={(values) => ({ title: "Use this credit?", label: "Use credit", rows: [{ label: "Date", value: String(values["date"]) }, { label: customer ? "Customer" : "Supplier", value: text(dialog.row, "party_name") }, { label: "Amount", value: money(Number(values["amount"])) }] })}
          onSubmit={async (valid) => { await run("applyCredit", valid); return "Credit used"; }}
          onClose={() => setDialog(null)}
        >
          {(values, set) => <OpenDocSelect scope={scope} side={side} partyId={text(dialog.row, "party_id")} value={String(values["documentId"])} onChange={(documentId, outstanding) => set({ documentId, ...(outstanding ? { amount: Math.min(outstanding, num(dialog.row, "remaining")) } : {}) })} currency={currency} />}
        </ActionDialog>
      )}
      {dialog?.kind === "refund" && (
        <ActionDialog
          title={`Refund ${text(dialog.row, "credit_number")}`}
          description={customer ? `Pay money back to ${text(dialog.row, "party_name")}.` : `Record money ${text(dialog.row, "party_name")} paid back to you.`}
          fields={[
            { name: "amount", label: "Refund amount", type: "number" },
            { name: "date", label: "Date", type: "date" },
            { name: "accountId", label: customer ? "Account it was paid from" : "Account the money went into", type: "select", options: accountOptions(accounts, isMoney, "Choose an account") },
          ]}
          initial={{ creditId: text(dialog.row, "id"), amount: num(dialog.row, "remaining"), date: today, accountId: "", idempotencyKey: key() }}
          schema={refundSchema}
          submitLabel="Continue"
          confirm={(values) => ({ title: "Record this refund?", label: "Record refund", rows: [{ label: "Date", value: String(values["date"]) }, { label: customer ? "Customer" : "Supplier", value: text(dialog.row, "party_name") }, { label: "Amount", value: money(Number(values["amount"])) }] })}
          onSubmit={async (valid) => { await run("refundCredit", valid); return "Refund recorded"; }}
          onClose={() => setDialog(null)}
        />
      )}
      {(dialog?.kind === "cancel" || dialog?.kind === "reverse") && (
        <ReasonDialog
          title={dialog.kind === "cancel" ? `Cancel ${text(dialog.row, "credit_number")}?` : `Reverse payment ${text(dialog.row, "number")}?`}
          description={dialog.kind === "cancel" ? "A reversing entry is added today. The original stays in your records." : `A reversing entry is added today and the ${noun}s become unpaid again.`}
          label={dialog.kind === "cancel" ? "Cancel it" : "Reverse payment"}
          schema={reverseAnySchema}
          base={{ type: dialog.kind === "cancel" ? "credit" : customer ? "receipt" : "supplier_payment", id: text(dialog.row, "id") }}
          rows={[{ label: "Date", value: today }, { label: customer ? "Customer" : "Supplier", value: text(dialog.row, "party_name") }, { label: "Amount", value: money(num(dialog.row, dialog.kind === "cancel" ? "total" : "amount")) }]}
          onRun={async (valid) => { await run("reverse", valid); return dialog.kind === "cancel" ? "Cancelled" : "Payment reversed"; }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "multi" && <MultiPayment scope={scope} side={side} currency={currency} accounts={accounts} partyOptions={partyOptions} partyName={partyName} today={today} onClose={() => setDialog(null)} />}
    </>
  );
}

function MultiPayment({ scope, side, currency, accounts, partyOptions, partyName, today, onClose }: { scope: Scope; side: "customer" | "supplier"; currency: string; accounts: Account[]; partyOptions: readonly (readonly [string, string])[]; partyName: (id: string) => string; today: string; onClose: () => void }) {
  const customer = side === "customer";
  const fe = useFormErrors();
  const run = useBooksAction(scope);
  const [form, setForm] = useState({ partyId: "", date: today, accountId: "", reference: "", total: "" });
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [key] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState<z.infer<typeof allocationSchema> | null>(null);
  const [busy, setBusy] = useState(false);
  const docs = useBooksView(scope, "open_documents", { side, partyId: form.partyId }, Boolean(form.partyId));
  const rows = rowsOf(docs.data);
  const sum = Object.values(amounts).reduce((total, value) => total + (Number(value) || 0), 0);
  const noun = customer ? "invoice" : "bill";
  function spread(total: string) {
    const result = spreadPayment(Number(total) || 0, rows.map((row) => ({ id: text(row, "id"), outstanding: num(row, "outstanding") })));
    setAmounts(Object.fromEntries(Object.entries(result.allocations).map(([id, value]) => [id, String(value)])));
  }
  async function confirm() {
    if (!pending) return;
    setBusy(true);
    try {
      await run(customer ? "receivePayment" : "payBills", pending);
      toast.success(customer ? "Payment received recorded" : "Payment recorded");
      onClose();
    } catch (cause) {
      setPending(null);
      fe.fail(cause, "The payment could not be recorded");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Dialog open={!pending} onOpenChange={(open) => !open && !busy && !pending && onClose()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogTitle>{customer ? "One payment for several invoices" : "One payment for several bills"}</DialogTitle>
          <DialogDescription>Enter the total, then check how it is shared. It is spread across the oldest {noun}s first.</DialogDescription>
          <form
            className="platform-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              const valid = fe.check(allocationSchema, { partyId: form.partyId, date: form.date, accountId: form.accountId, reference: form.reference, idempotencyKey: key, allocations: Object.entries(amounts).filter(([, value]) => Number(value) > 0).map(([documentId, amount]) => ({ documentId, amount })) });
              if (valid) setPending(valid);
            }}
          >
            <div className="books-form-grid">
              <label>
                {customer ? "Customer" : "Supplier"}
                <select aria-label={customer ? "Customer" : "Supplier"} {...fe.field("partyId")} value={form.partyId} onChange={(event) => { setForm({ ...form, partyId: event.target.value }); setAmounts({}); }}>
                  {partyOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
                {fe.error("partyId")}
              </label>
              <label>
                Date
                <Input type="date" aria-label="Date" {...fe.field("date")} value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
                {fe.error("date")}
              </label>
              <label>
                {customer ? "Account the money went into" : "Account it was paid from"}
                <select aria-label="Money account" {...fe.field("accountId")} value={form.accountId} onChange={(event) => setForm({ ...form, accountId: event.target.value })}>
                  {accountOptions(accounts, isMoney, "Choose an account").map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
                {fe.error("accountId")}
              </label>
              <label>
                Reference
                <Input aria-label="Reference" maxLength={120} value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} />
              </label>
              <label className="kit-wide">
                Total {customer ? "received" : "paid"}
                <Input aria-label="Total amount" type="number" min="0" step="0.01" inputMode="decimal" value={form.total} onChange={(event) => { setForm({ ...form, total: event.target.value }); spread(event.target.value); }} />
              </label>
            </div>
            {form.partyId && (docs.isPending ? <p role="status">Loading unpaid {noun}s…</p> : !rows.length ? <p className="section-note">There are no unpaid {noun}s for {partyName(form.partyId)}.</p> : (
              <ul className="allocation-list" {...fe.field("allocations")}>
                {rows.map((row) => (
                  <li key={text(row, "id")}>
                    <span>
                      <strong>{text(row, "number")}</strong>
                      <small>Due {text(row, "due_date")} · {formatMoney(num(row, "outstanding"), currency)} unpaid</small>
                    </span>
                    <Input aria-label={`Amount for ${text(row, "number")}`} type="number" min="0" max={num(row, "outstanding")} step="0.01" inputMode="decimal" value={amounts[text(row, "id")] ?? ""} onChange={(event) => setAmounts({ ...amounts, [text(row, "id")]: event.target.value })} />
                  </li>
                ))}
              </ul>
            ))}
            {fe.error("allocations")}
            <p className="allocation-total">Shared out: <strong>{formatMoney(sum, currency)}</strong></p>
            {fe.summary}
            <div className="form-actions">
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : null}Continue</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {pending && (
        <PostingConfirm open title={customer ? "Record this payment received?" : "Record this payment?"} rows={[{ label: "Date", value: pending.date }, { label: customer ? "Customer" : "Supplier", value: partyName(pending.partyId) }, { label: "Total", value: formatMoney(pending.allocations.reduce((total, item) => total + item.amount, 0), currency) }, { label: customer ? "Invoices" : "Bills", value: String(pending.allocations.length) }]} confirmLabel="Record payment" busy={busy} onConfirm={() => void confirm()} onCancel={() => setPending(null)} />
      )}
    </>
  );
}
