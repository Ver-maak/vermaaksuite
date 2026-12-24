import { useState } from "react";
import { z } from "zod";
import { BookOpenCheck, CalendarCheck2, LoaderCircle, Lock, LockOpen, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/books";
import { journalSchema, journalTotals, num, periodSchema, reverseAnySchema, rowsOf, rulesSchema, text, type Row } from "@/lib/books-advanced";
import { useFormErrors } from "@/hooks/use-form-errors";
import { PostingConfirm } from "./posting-confirm";
import { SearchBox, Term } from "./books-list";
import { ActionDialog, DataList, ReasonDialog, statusTag, useBooksAction, useBooksView, type Account, type Scope } from "./books-kit";

type Line = { accountId: string; debit: string; credit: string; description: string };
const blank = (): Line => ({ accountId: "", debit: "", credit: "", description: "" });

/** Manual journals: draft, approval when above the limit, finalise and reversal. */
export function ManualJournalsPage({ scope, currency, accounts, canManage, canPost, today }: { scope: Scope; currency: string; accounts: Account[]; canManage: boolean; canPost: boolean; today: string }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const list = useBooksView(scope, "journals", { search, offset: page * 50 });
  const run = useBooksAction(scope);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [posting, setPosting] = useState<Row | null>(null);
  const [reversing, setReversing] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const act = async (action: "postJournal" | "requestApproval" | "saveJournal", payload: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      await run(action, payload);
      toast.success(done);
      setPosting(null);
    } catch (cause) {
      setPosting(null);
      toast.error(cause instanceof Error ? cause.message : "This could not be completed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="list-toolbar">
        <SearchBox label="Search journals" value={search} onChange={(value) => { setSearch(value); setPage(0); }} />
        {canManage && (
          <div className="list-actions">
            <Button onClick={() => setEditing("new")}><Plus />New journal</Button>
          </div>
        )}
      </div>
      <DataList
        query={list}
        rows={rowsOf(list.data)}
        page={page}
        total={num(list.data, "total")}
        onPage={setPage}
        icon={<BookOpenCheck />}
        empty={search ? `Nothing matches “${search}”` : "No manual journals yet"}
        emptyHint="Use a journal for adjustments an accountant asks for, such as depreciation or accruals."
        columns={[
          { head: "Number", cell: (row) => text(row, "journal_number") },
          { head: "Date", cell: (row) => text(row, "entry_date") },
          { head: "Description", cell: (row) => text(row, "memo") },
          { head: "Total", cell: (row) => formatMoney(num(row, "total"), currency) },
          { head: "Status", cell: (row) => (text(row, "status") === "posted" ? statusTag("Finalised", "good") : text(row, "status") === "reversed" ? statusTag("Reversed", "warn") : statusTag(text(row, "approval") === "pending" ? "Waiting for approval" : text(row, "approval") === "approved" ? "Approved draft" : "Draft")) },
          {
            head: "Actions",
            cell: (row) => (
              <span className="row-actions">
                {text(row, "status") === "draft" && canManage && <Button variant="outline" size="sm" onClick={() => setEditing(row)}>Edit</Button>}
                {text(row, "status") === "draft" && canPost && <Button size="sm" onClick={() => setPosting(row)}>Finalise</Button>}
                {text(row, "status") === "draft" && canManage && !text(row, "approval") && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void act("requestApproval", { type: "manual_journal", recordId: text(row, "id") }, "Approval requested")}>Ask for approval</Button>}
                {text(row, "status") === "draft" && canManage && <Button variant="ghost" size="icon" aria-label={`Discard ${text(row, "journal_number")}`} title="Discard draft" disabled={busy} onClick={() => void act("saveJournal", { id: text(row, "id"), discard: true }, "Draft discarded")}><Trash2 /></Button>}
                {text(row, "status") === "posted" && canPost && <Button variant="ghost" size="sm" onClick={() => setReversing(row)}>Reverse</Button>}
              </span>
            ),
          },
        ]}
      />
      {editing && <JournalEditor scope={scope} currency={currency} accounts={accounts} today={today} journal={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {posting && (
        <PostingConfirm open title="Finalise this journal?" rows={[{ label: "Date", value: text(posting, "entry_date") }, { label: "Description", value: text(posting, "memo") }, { label: "Total", value: formatMoney(num(posting, "total"), currency) }]} confirmLabel="Finalise" busy={busy} onConfirm={() => void act("postJournal", { id: text(posting, "id") }, "Journal finalised")} onCancel={() => setPosting(null)} />
      )}
      {reversing && (
        <ReasonDialog title={`Reverse ${text(reversing, "journal_number")}?`} description="A reversing entry is added today. The original stays in your records." label="Reverse journal" schema={reverseAnySchema} base={{ type: "manual_journal", id: text(reversing, "id") }} rows={[{ label: "Date", value: today }, { label: "Description", value: text(reversing, "memo") }, { label: "Total", value: formatMoney(num(reversing, "total"), currency) }]} onRun={async (valid) => { await run("reverse", valid); return "Journal reversed"; }} onClose={() => setReversing(null)} />
      )}
    </>
  );
}

function JournalEditor({ scope, currency, accounts, today, journal, onClose }: { scope: Scope; currency: string; accounts: Account[]; today: string; journal: Row | null; onClose: () => void }) {
  const fe = useFormErrors();
  const run = useBooksAction(scope);
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState(journal ? text(journal, "entry_date") : today);
  const [memo, setMemo] = useState(journal ? text(journal, "memo") : "");
  const [lines, setLines] = useState<Line[]>(() => {
    const saved = journal ? rowsOf(journal, "lines") : [];
    return saved.length ? saved.map((line) => ({ accountId: text(line, "accountId"), debit: num(line, "debit") ? String(num(line, "debit")) : "", credit: num(line, "credit") ? String(num(line, "credit")) : "", description: text(line, "description") })) : [blank(), blank()];
  });
  const totals = journalTotals(lines.map((line) => ({ debit: Number(line.debit) || 0, credit: Number(line.credit) || 0 })));
  const usable = accounts.filter((account) => account.active && !["accounts_receivable", "accounts_payable"].includes(account.system_key ?? ""));
  const change = (index: number, changes: Partial<Line>) => setLines(lines.map((line, position) => (position === index ? { ...line, ...changes } : line)));
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const valid = fe.check(journalSchema, { ...(journal ? { id: text(journal, "id") } : {}), date, memo, lines: lines.filter((line) => line.accountId || line.debit || line.credit).map((line) => ({ ...line, debit: line.debit || 0, credit: line.credit || 0 })) });
    if (!valid) return;
    setBusy(true);
    try {
      await run("saveJournal", valid);
      toast.success("Draft journal saved");
      onClose();
    } catch (cause) {
      fe.fail(cause, "The journal could not be saved");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogTitle>{journal ? `Edit ${text(journal, "journal_number")}` : "New manual journal"}</DialogTitle>
        <DialogDescription>Saved as a draft. Nothing changes in your accounts until it is finalised.</DialogDescription>
        <form className="platform-form" noValidate onSubmit={submit}>
          <div className="books-form-grid">
            <label>
              Date
              <Input type="date" aria-label="Journal date" {...fe.field("date")} value={date} onChange={(event) => setDate(event.target.value)} />
              {fe.error("date")}
            </label>
            <label>
              Description
              <Input aria-label="Journal description" maxLength={200} {...fe.field("memo")} value={memo} onChange={(event) => setMemo(event.target.value)} />
              {fe.error("memo")}
            </label>
          </div>
          <ul className="journal-lines">
            {lines.map((line, index) => (
              <li key={index}>
                <label>
                  Account
                  <select aria-label={`Account, line ${index + 1}`} {...fe.field(`lines.${index}.accountId`)} value={line.accountId} onChange={(event) => change(index, { accountId: event.target.value })}>
                    <option value="">Choose an account</option>
                    {usable.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
                  </select>
                  {fe.error(`lines.${index}.accountId`)}
                </label>
                <label>
                  <Term name="Debit" />
                  <Input aria-label={`Debit, line ${index + 1}`} type="number" min="0" step="0.01" inputMode="decimal" {...fe.field(`lines.${index}.debit`)} value={line.debit} onChange={(event) => change(index, { debit: event.target.value, ...(event.target.value ? { credit: "" } : {}) })} />
                  {fe.error(`lines.${index}.debit`)}
                </label>
                <label>
                  <Term name="Credit" />
                  <Input aria-label={`Credit, line ${index + 1}`} type="number" min="0" step="0.01" inputMode="decimal" value={line.credit} onChange={(event) => change(index, { credit: event.target.value, ...(event.target.value ? { debit: "" } : {}) })} />
                </label>
                <label>
                  Note
                  <Input aria-label={`Note, line ${index + 1}`} maxLength={200} value={line.description} onChange={(event) => change(index, { description: event.target.value })} />
                </label>
                {lines.length > 2 && <Button type="button" variant="ghost" size="icon" aria-label={`Remove line ${index + 1}`} onClick={() => setLines(lines.filter((_, position) => position !== index))}><Trash2 /></Button>}
              </li>
            ))}
          </ul>
          <div className="journal-foot" {...fe.field("lines")}>
            <Button type="button" variant="outline" onClick={() => setLines([...lines, blank()])}><Plus />Add line</Button>
            <span>Debits <strong>{formatMoney(totals.debit, currency)}</strong></span>
            <span>Credits <strong>{formatMoney(totals.credit, currency)}</strong></span>
            <span className={totals.difference ? "form-error" : ""}>{totals.difference ? `Out by ${formatMoney(Math.abs(totals.difference), currency)}` : "Balanced"}</span>
          </div>
          {fe.error("lines")}
          {fe.summary}
          <div className="form-actions">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : null}Save draft</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const typeLabels: Record<string, string> = { supplier_bill: "Supplier bill", supplier_payment: "Payment to supplier", manual_journal: "Manual journal" };
/** Approval limits by amount, and the requests waiting for a decision. */
export function ApprovalsPage({ scope, currency, canManage }: { scope: Scope; currency: string; canManage: boolean }) {
  const view = useBooksView(scope, "approvals");
  const run = useBooksAction(scope);
  const [dialog, setDialog] = useState<"rules" | "request" | null>(null);
  const [deciding, setDeciding] = useState<{ row: Row; approve: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const rules = (view.data?.["rules"] ?? null) as Row | null;
  const canApprove = view.data?.["canApprove"] === true;
  const candidates = rowsOf(view.data, "candidates");
  const limitText = (key: string) => (rules && rules[key] !== null && rules[key] !== undefined ? `${formatMoney(num(rules, key), currency)} or more` : "No approval needed");
  return (
    <>
      <section className="report-section">
        <div className="section-title">
          <h2>Approval limits</h2>
          {canApprove && <Button variant="outline" onClick={() => setDialog("rules")}><ShieldCheck />Change limits</Button>}
        </div>
        <dl className="confirm-list approval-rules">
          <div><dt>Supplier bills</dt><dd>{limitText("bill_limit")}</dd></div>
          <div><dt>Payments to suppliers</dt><dd>{limitText("payment_limit")}</dd></div>
          <div><dt>Manual journals</dt><dd>{limitText("journal_limit")}</dd></div>
          <div><dt>Approving your own request</dt><dd>{rules && rules["prevent_self_approval"] === false ? "Allowed" : "Not allowed"}</dd></div>
        </dl>
      </section>
      <section className="report-section">
        <div className="section-title">
          <h2>Requests</h2>
          {canManage && <Button onClick={() => setDialog("request")}><Plus />Ask for approval</Button>}
        </div>
        <DataList
          query={view}
          rows={rowsOf(view.data)}
          icon={<ShieldCheck />}
          empty="No approval requests"
          emptyHint="When a bill, payment or journal is above its limit, ask for approval here before finalising it."
          columns={[
            { head: "Request", cell: (row) => <>{text(row, "label")}<small className="table-secondary">{typeLabels[text(row, "record_type")]}</small></> },
            { head: "Amount", cell: (row) => formatMoney(num(row, "amount"), currency) },
            { head: "Asked by", cell: (row) => <>{text(row, "requested_name") || "A team member"}<small className="table-secondary">{text(row, "created_at").slice(0, 10)}</small></> },
            { head: "Status", cell: (row) => { const status = text(row, "status"); return <>{statusTag(status === "pending" ? "Waiting" : status === "approved" ? "Approved" : status === "used" ? "Approved and used" : "Not approved", status === "pending" ? "warn" : status === "rejected" ? "muted" : "good")}{text(row, "decided_name") && <small className="table-secondary">by {text(row, "decided_name")}{text(row, "note") ? ` · ${text(row, "note")}` : ""}</small>}</>; } },
            { head: "Actions", cell: (row) => (canApprove && text(row, "status") === "pending" ? <span className="row-actions"><Button size="sm" onClick={() => setDeciding({ row, approve: true })}>Approve</Button><Button variant="outline" size="sm" onClick={() => setDeciding({ row, approve: false })}>Decline</Button></span> : null) },
          ]}
        />
      </section>
      {dialog === "rules" && (
        <ActionDialog
          title="Approval limits"
          description="Leave a limit empty if no approval is needed. Anything at or above a limit must be approved before it can be finalised or paid."
          fields={[
            { name: "billLimit", label: "Supplier bills from", type: "number" },
            { name: "paymentLimit", label: "Payments to suppliers from", type: "number" },
            { name: "journalLimit", label: "Manual journals from", type: "number" },
            { name: "preventSelfApproval", label: "People cannot approve their own requests", type: "checkbox" },
          ]}
          initial={{ billLimit: rules?.["bill_limit"] != null ? String(rules["bill_limit"]) : "", paymentLimit: rules?.["payment_limit"] != null ? String(rules["payment_limit"]) : "", journalLimit: rules?.["journal_limit"] != null ? String(rules["journal_limit"]) : "", preventSelfApproval: rules?.["prevent_self_approval"] !== false }}
          schema={rulesSchema}
          submitLabel="Save limits"
          onSubmit={async (valid) => { await run("saveRules", valid); return "Approval limits saved"; }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "request" && (
        <ActionDialog
          title="Ask for approval"
          description="Choose the draft bill, the bill to be paid, or the draft journal that needs approval."
          fields={[{ name: "record", label: "Document", type: "select", options: [["", candidates.length ? "Choose a document" : "Nothing is waiting"] as const, ...candidates.map((row) => [`${text(row, "type")}|${text(row, "id")}`, `${text(row, "label")} · ${formatMoney(num(row, "amount"), currency)}`] as const)] }]}
          initial={{ record: "" }}
          schema={requestSchema}
          submitLabel="Ask for approval"
          onSubmit={async (valid) => { const [type, recordId] = String(valid["record"]).split("|"); await run("requestApproval", { type, recordId }); return "Approval requested"; }}
          onClose={() => setDialog(null)}
        />
      )}
      {deciding && (
        <PostingConfirm
          open
          title={deciding.approve ? "Approve this request?" : "Decline this request?"}
          description={deciding.approve ? "The person who asked can then finalise or pay it." : "The person who asked is told it was not approved."}
          rows={[{ label: "Request", value: text(deciding.row, "label") }, { label: "Asked by", value: text(deciding.row, "requested_name") || "A team member" }, { label: "Amount", value: formatMoney(num(deciding.row, "amount"), currency) }]}
          confirmLabel={deciding.approve ? "Approve" : "Decline"}
          busy={busy}
          onCancel={() => setDeciding(null)}
          onConfirm={async () => {
            setBusy(true);
            try {
              await run("decideApproval", { id: text(deciding.row, "id"), approve: deciding.approve });
              toast.success(deciding.approve ? "Approved" : "Declined");
            } catch (cause) {
              toast.error(cause instanceof Error ? cause.message : "This could not be completed");
            } finally {
              setBusy(false);
              setDeciding(null);
            }
          }}
        />
      )}
    </>
  );
}
const requestSchema = z.object({ record: z.string().min(10, "Choose a document") });

/** Closing a month stops new entries being dated in it; reopening needs a reason too. */
export function PeriodsPage({ scope, today }: { scope: Scope; today: string }) {
  const view = useBooksView(scope, "periods");
  const run = useBooksAction(scope);
  const [target, setTarget] = useState<Row | null>(null);
  const canClose = view.data?.["canClose"] === true;
  const closing = target ? text(target, "status") === "open" : false;
  const month = (row: Row) => new Date(`${text(row, "starts_on")}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <>
      {!canClose && !view.isPending && <p className="section-note">Only people with permission to close months can close or reopen them.</p>}
      <DataList
        query={view}
        rows={rowsOf(view.data)}
        icon={<CalendarCheck2 />}
        empty="No months yet"
        emptyHint="Months appear here once a financial year is open."
        columns={[
          { head: "Month", cell: (row) => <>{month(row)}<small className="table-secondary">{text(row, "year_name")}{text(row, "starts_on") <= today && today <= text(row, "ends_on") ? " · This month" : ""}</small></> },
          { head: "Entries", cell: (row) => String(num(row, "entries")) },
          { head: "Status", cell: (row) => (text(row, "status") === "open" ? statusTag("Open", "good") : statusTag("Closed", "warn")) },
          { head: "Last change", cell: (row) => { const event = row["last_event"] as Row | null | undefined; return event ? <>{text(event, "action") === "closed" ? "Closed" : "Reopened"} by {text(event, "by") || "a team member"}<small className="table-secondary">{text(event, "at").slice(0, 10)} · {text(event, "reason")}</small></> : "—"; } },
          { head: "Actions", cell: (row) => (canClose ? <Button variant="outline" size="sm" onClick={() => setTarget(row)}>{text(row, "status") === "open" ? <><Lock />Close month</> : <><LockOpen />Reopen</>}</Button> : null) },
        ]}
      />
      {target && (
        <ReasonDialog
          title={closing ? `Close ${month(target)}?` : `Reopen ${month(target)}?`}
          description={closing ? "Nothing new can be dated in a closed month. You can reopen it later with a reason." : "Entries can be dated in this month again. The reopening is recorded."}
          label={closing ? "Close month" : "Reopen month"}
          schema={periodSchema}
          base={{ periodId: text(target, "id"), status: closing ? "closed" : "open" }}
          rows={[{ label: "Month", value: month(target) }, { label: "Entries", value: String(num(target, "entries")) }]}
          onRun={async (valid) => { await run("setPeriod", valid); return closing ? "Month closed" : "Month reopened"; }}
          onClose={() => setTarget(null)}
        />
      )}
    </>
  );
}
