import { useState } from "react";
import Decimal from "decimal.js";
import {
  ArrowLeftRight,
  Plus,
  Upload,
  Landmark,
  Check,
  Link2,
  Unlink,
  LockKeyhole,
} from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { formatMoney } from "@/lib/books";
import { useFormErrors } from "@/hooks/use-form-errors";
import { PostingConfirm, type ConfirmRow } from "./posting-confirm";
import { useBooksToday } from "./books-zone";
import {
  bankAccountSchema,
  bankTransactionSchema,
  mapStatementGrid,
  parseCsvGrid,
  statementImportSchema,
  type FinanceWorkspace,
  type ImportMapping,
  type StatementRow,
} from "@/lib/books-finance";
import type { BooksData, FinanceExecute } from "./supplier-bill-editor";
import { CreateFromLine, SuggestMatches } from "./books-bank-help";
export function BankingPanel({
  organisationId,
  legalEntityId,
  currency,
  base,
  finance,
  execute,
  busy,
  accountId,
  setAccountId,
  statementId,
  setStatementId,
  from,
  to,
  setFrom,
  setTo,
}: {
  organisationId: string;
  legalEntityId: string;
  currency: string;
  base: BooksData;
  finance: FinanceWorkspace;
  execute: FinanceExecute;
  busy: boolean;
  accountId: string;
  setAccountId: (id: string) => void;
  statementId: string;
  setStatementId: (id: string) => void;
  from: string;
  to: string;
  setFrom: (v: string) => void;
  setTo: (v: string) => void;
}) {
  const [dialog, setDialog] = useState<"import" | "transaction" | "account" | null>(null);
  const [error, setError] = useState("");
  const today = useBooksToday();
  const fe = useFormErrors();
  const [confirm, setConfirm] = useState<{
    title: string;
    label: string;
    description?: string;
    rows: ConfirmRow[];
    run: () => Promise<void>;
  } | null>(null);
  const [fileBusy, setFileBusy] = useState(false);
  const [newAccount, setNewAccount] = useState({ code: "", name: "" });
  const [transaction, setTransaction] = useState(() => ({
    accountId,
    counterAccountId: "",
    kind: "transfer" as "transfer" | "charge",
    amount: 0,
    date: today,
    reference: "",
    idempotencyKey: crypto.randomUUID(),
  }));
  const [grid, setGrid] = useState<unknown[][]>([]);
  const [rows, setRows] = useState<StatementRow[]>([]);
  const [mapping, setMapping] = useState<ImportMapping>({
    date: "",
    amount: "",
    debit: "",
    credit: "",
    description: "",
    reference: "",
  });
  const [statement, setStatement] = useState({
    accountId,
    name: "",
    from,
    to,
    openingBalance: "0",
    closingBalance: "0",
  });
  const [choices, setChoices] = useState<Record<string, string>>({});
  const selected = finance.statements.find((s) => s.id === statementId);
  const reconciliation = finance.reconciliation;
  const difference = reconciliation
    ? new Decimal(reconciliation.bookBalance)
        .minus(reconciliation.outstanding)
        .minus(reconciliation.statementBalance)
        .toDecimalPlaces(2)
        .toNumber()
    : 0;
  const unmatchedCount = finance.statementLines.filter((l) => !l.journal_line_id).length;
  const selectedAccount = finance.accounts.find((a) => a.id === accountId);
  const counterAccounts =
    transaction.kind === "transfer"
      ? finance.accounts.filter((a) => a.id !== transaction.accountId)
      : base.accounts.filter(
          (a) =>
            a.active &&
            !a.system_key &&
            ["operating_expense", "other_expense"].includes(a.account_type),
        );
  function open(value: typeof dialog) {
    setError("");
    fe.clear();
    setDialog(value);
    if (value === "transaction")
      setTransaction({
        accountId,
        counterAccountId: "",
        kind: "transfer",
        amount: 0,
        date: today,
        reference: "",
        idempotencyKey: crypto.randomUUID(),
      });
    if (value === "import") {
      setGrid([]);
      setRows([]);
      setStatement({ accountId, name: "", from, to, openingBalance: "0", closingBalance: "0" });
    }
  }
  async function readFile(file: File) {
    setFileBusy(true);
    setError("");
    setRows([]);
    setGrid([]);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("Choose a statement file smaller than 5 MB");
      let parsed: unknown[][];
      if (file.name.toLowerCase().endsWith(".xlsx")) {
        const { readSheet } = await import("read-excel-file/browser");
        parsed = await readSheet(file, 1);
      } else if (file.name.toLowerCase().endsWith(".csv")) parsed = parseCsvGrid(await file.text());
      else throw new Error("Choose a CSV or XLSX statement");
      const headers = parsed[0]?.map(String) ?? [];
      if (new Set(headers).size !== headers.length)
        throw new Error("Statement column names must be unique");
      const pick = (names: string[]) =>
        headers.find((h) => names.includes(h.trim().toLowerCase())) ?? "";
      const guess = {
        date: pick(["date", "transaction date", "value date"]),
        amount: pick(["amount", "signed amount"]),
        debit: pick(["debit", "withdrawal", "money out"]),
        credit: pick(["credit", "deposit", "money in"]),
        description: pick(["description", "details", "narration"]),
        reference: pick(["reference", "transaction id", "ref"]),
      };
      setGrid(parsed);
      setMapping(guess);
      setStatement((v) => ({ ...v, name: file.name }));
      try {
        const preview = mapStatementGrid(parsed, guess);
        setRows(preview);
        const dates = preview.map((r) => r.date).sort();
        setStatement((v) => ({ ...v, from: dates[0] ?? v.from, to: dates.at(-1) ?? v.to }));
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Choose the statement columns");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to read statement");
    } finally {
      setFileBusy(false);
    }
  }
  function preview() {
    setError("");
    try {
      setRows(mapStatementGrid(grid, mapping));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to read columns");
    }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      if (dialog === "account") {
        const valid = fe.check(bankAccountSchema, newAccount);
        if (!valid) return;
        const result = await execute({
          organisationId,
          legalEntityId,
          action: "bankAccount",
          ...valid,
        });
        if (result.id) setAccountId(result.id);
      }
      if (dialog === "transaction") {
        const valid = fe.check(bankTransactionSchema, transaction);
        if (!valid) return;
        const name = (id: string) =>
          finance.accounts.find((a) => a.id === id)?.name ??
          base.accounts.find((a) => a.id === id)?.name ??
          "—";
        setConfirm({
          title: valid.kind === "transfer" ? "Post this transfer?" : "Post this bank charge?",
          label: "Post movement",
          rows: [
            { label: "Date", value: valid.date },
            { label: "From", value: name(valid.accountId) },
            {
              label: valid.kind === "transfer" ? "To" : "Expense account",
              value: name(valid.counterAccountId),
            },
            { label: "Amount", value: formatMoney(valid.amount, currency) },
          ],
          run: async () => {
            try {
              await execute({
                organisationId,
                legalEntityId,
                action: "bankTransaction",
                payload: valid,
              });
              setDialog(null);
            } catch (cause) {
              fe.fail(cause, "Unable to post this movement");
            } finally {
              setConfirm(null);
            }
          },
        });
        return;
      }
      if (dialog === "import") {
        const mapped = mapStatementGrid(grid, mapping);
        const payload = fe.check(statementImportSchema, { ...statement, rows: mapped });
        if (!payload) return;
        const result = await execute({
          organisationId,
          legalEntityId,
          action: "importStatement",
          payload,
        });
        if (result.id) {
          setAccountId(payload.accountId);
          setStatementId(result.id);
        }
      }
      setDialog(null);
    } catch (cause) {
      fe.fail(cause, "Unable to save bank operation");
    }
  }
  return (
    <>
      <div className="finance-toolbar">
        <label className="text-sm">
          Money account
          <select
            aria-label="Bank account"
            value={accountId}
            onChange={(e) => {
              setAccountId(e.target.value);
              setStatementId("");
              setChoices({});
            }}
          >
            {finance.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} · {a.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          {base.canManage && (
            <>
              <Button variant="outline" onClick={() => open("account")}>
                <Plus />
                Add money account
              </Button>
              <Button variant="outline" onClick={() => open("import")}>
                <Upload />
                Import statement
              </Button>
            </>
          )}
          {base.canPost && (
            <Button onClick={() => open("transaction")}>
              <ArrowLeftRight />
              Money movement
            </Button>
          )}
        </div>
      </div>
      <div className="finance-summary">
        <span>
          Book balance as at {to}
          <strong>{formatMoney(selectedAccount?.balance ?? 0, currency)}</strong>
        </span>
        <span>
          Account<strong>{selectedAccount?.name ?? "—"}</strong>
        </span>
      </div>
      <div className="report-filters">
        <label>
          From
          <Input
            aria-label="Bank from date"
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          To
          <Input
            aria-label="Bank to date"
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      <section className="report-section">
        <div className="section-title">
          <h2>Posted account activity</h2>
          <span className="text-xs text-muted-foreground">
            Latest 1,000 lines in selected period
          </span>
        </div>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Journal</th>
                <th>Reference / memo</th>
                <th>Money in</th>
                <th>Money out</th>
                <th>Matched</th>
              </tr>
            </thead>
            <tbody>
              {finance.bankLines.map((line) => (
                <tr key={line.id}>
                  <td>{line.date}</td>
                  <td>{line.reference}</td>
                  <td>{line.memo || "—"}</td>
                  <td>{line.amount > 0 ? formatMoney(line.amount, currency) : "—"}</td>
                  <td>{line.amount < 0 ? formatMoney(-line.amount, currency) : "—"}</td>
                  <td>
                    {line.matched ? (
                      <Check className="size-4 text-success" aria-label="Matched" />
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!finance.bankLines.length && (
            <div className="empty-state">
              <Landmark />
              <h3>No posted movements in this period</h3>
            </div>
          )}
        </div>
      </section>
      <section className="report-section">
        <div className="section-title">
          <h2>Bank statements & reconciliation</h2>
          <span className="text-xs text-muted-foreground">Latest 100 statements</span>
        </div>
        <select
          aria-label="Bank statement"
          value={statementId}
          onChange={(e) => {
            setStatementId(e.target.value);
            setChoices({});
          }}
        >
          <option value="">Select statement</option>
          {finance.statements.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.starts_on}–{s.ends_on} · {s.status}
            </option>
          ))}
        </select>
        {selected && (
          <>
            <div className="finance-summary">
              <span>
                Opening statement balance
                <strong>{formatMoney(selected.opening_balance, currency)}</strong>
              </span>
              <span>
                Closing statement balance
                <strong>{formatMoney(selected.closing_balance, currency)}</strong>
              </span>
              <span>
                Status
                <strong>
                  {selected.status === "reconciled"
                    ? "Reconciled"
                    : `${finance.statementLines.length - unmatchedCount} / ${finance.statementLines.length} matched`}
                </strong>
              </span>
            </div>
            {reconciliation && (
              <div className="finance-summary">
                <span>
                  Book balance at statement end
                  <strong>{formatMoney(reconciliation.bookBalance, currency)}</strong>
                </span>
                <span>
                  Outstanding book movements
                  <strong>{formatMoney(reconciliation.outstanding, currency)}</strong>
                </span>
                <span>
                  Adjusted book balance
                  <strong>
                    {formatMoney(
                      new Decimal(reconciliation.bookBalance)
                        .minus(reconciliation.outstanding)
                        .toNumber(),
                      currency,
                    )}
                  </strong>
                </span>
                <span>
                  Difference<strong>{formatMoney(difference, currency)}</strong>
                </span>
              </div>
            )}
            {selected.status === "open" && base.canPost && unmatchedCount > 0 && (
              <div className="list-actions">
                <SuggestMatches scope={{ organisationId, legalEntityId }} statementId={selected.id} disabled={busy} onSuggest={(found) => setChoices((current) => ({ ...current, ...found }))} />
              </div>
            )}
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Description / reference</th>
                    <th>Signed amount</th>
                    <th>Posted transaction</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {finance.statementLines.map((line) => {
                    const candidates = finance.matchCandidates
                      .filter((c) => new Decimal(c.amount).equals(line.amount))
                      .sort(
                        (a, b) =>
                          Math.abs(
                            new Date(a.date).getTime() - new Date(line.transaction_date).getTime(),
                          ) -
                          Math.abs(
                            new Date(b.date).getTime() - new Date(line.transaction_date).getTime(),
                          ),
                      );
                    const choice =
                      choices[line.id] ??
                      (candidates.length === 1 ? (candidates[0]?.id ?? "") : "");
                    return (
                      <tr key={line.id}>
                        <td>{line.transaction_date}</td>
                        <td>
                          {line.description}
                          <small className="table-secondary">{line.reference}</small>
                        </td>
                        <td>{formatMoney(line.amount, currency)}</td>
                        <td>
                          {line.journal_line_id ? (
                            <span className="neutral-tag">
                              <Check className="size-3" />
                              Matched
                            </span>
                          ) : (
                            <select
                              aria-label={`Match ${line.description || line.reference || line.transaction_date}`}
                              value={choice}
                              disabled={selected.status === "reconciled" || !base.canPost || busy}
                              onChange={(e) =>
                                setChoices((v) => ({ ...v, [line.id]: e.target.value }))
                              }
                            >
                              <option value="">
                                {candidates.length
                                  ? "Select matching transaction"
                                  : "No equal-amount transaction"}
                              </option>
                              {candidates.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.date} · {c.memo || c.reference} ·{" "}
                                  {formatMoney(c.amount, currency)}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td>
                          {selected.status === "open" &&
                            base.canPost &&
                            (line.journal_line_id ? (
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Remove match"
                                aria-label={`Unmatch ${line.description || line.reference}`}
                                disabled={busy}
                                onClick={() =>
                                  void execute({
                                    organisationId,
                                    legalEntityId,
                                    action: "match",
                                    id: line.id,
                                    journalLineId: null,
                                  }).catch(() => {})
                                }
                              >
                                <Unlink />
                              </Button>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busy || !choice}
                                onClick={() =>
                                  void execute({
                                    organisationId,
                                    legalEntityId,
                                    action: "match",
                                    id: line.id,
                                    journalLineId: choice,
                                  }).catch(() => {})
                                }
                              >
                                <Link2 />
                                Match
                              </Button>
                            ))}
                          {selected.status === "open" && base.canPost && !line.journal_line_id && (
                            <CreateFromLine scope={{ organisationId, legalEntityId }} line={line} accounts={base.accounts} currency={currency} disabled={busy} />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {selected.status === "open" && base.canPost && (
              <Button
                className="mt-4"
                disabled={busy || unmatchedCount > 0 || !reconciliation || difference !== 0}
                onClick={() =>
                  setConfirm({
                    title: "Finalise this reconciliation?",
                    label: "Finalise",
                    description:
                      "A finalised statement is locked: its matches can no longer be changed.",
                    rows: [
                      { label: "Statement end date", value: selected.ends_on },
                      { label: "Account", value: selectedAccount?.name ?? "—" },
                      {
                        label: "Closing balance",
                        value: formatMoney(selected.closing_balance, currency),
                      },
                    ],
                    run: async () => {
                      await execute({
                        organisationId,
                        legalEntityId,
                        action: "reconcile",
                        id: selected.id,
                      })
                        .catch(() => {})
                        .finally(() => setConfirm(null));
                    },
                  })
                }
              >
                <LockKeyhole />
                Finalise reconciliation
              </Button>
            )}
          </>
        )}
        {!finance.statements.length && (
          <div className="empty-state">
            <Upload />
            <h3>No statements imported</h3>
          </div>
        )}
      </section>
      <Dialog
        open={dialog !== null}
        onOpenChange={(openDialog) => {
          if (!openDialog && !busy) setDialog(null);
        }}
      >
        <DialogContent
          className={
            dialog === "import"
              ? "max-w-3xl max-h-[90vh] overflow-y-auto"
              : "max-h-[90vh] overflow-y-auto"
          }
        >
          <DialogTitle>
            {dialog === "import"
              ? "Import bank statement"
              : dialog === "account"
                ? "Add money account"
                : "Record money movement"}
          </DialogTitle>
          <DialogDescription>
            {dialog === "import" ? `${currency} · money in positive, money out negative` : currency}
          </DialogDescription>
          <form onSubmit={submit} className="space-y-4" noValidate>
            {dialog === "account" && (
              <>
                <label className="block text-sm">
                  Account code
                  <Input
                    {...fe.field("code")} aria-label="Money account code"
                    value={newAccount.code}
                    onChange={(e) => setNewAccount((v) => ({ ...v, code: e.target.value }))}
                    required
                  />
                {fe.error("code")}</label>
                <label className="block text-sm">
                  Account name
                  <Input
                    {...fe.field("name")} aria-label="Money account name"
                    value={newAccount.name}
                    onChange={(e) => setNewAccount((v) => ({ ...v, name: e.target.value }))}
                    required
                  />
                {fe.error("name")}</label>
              </>
            )}
            {dialog === "transaction" && (
              <div className="finance-form-grid">
                <label>
                  Movement
                  <select
                    aria-label="Money movement type"
                    value={transaction.kind}
                    onChange={(e) =>
                      setTransaction((v) => ({
                        ...v,
                        kind: e.target.value === "charge" ? "charge" : "transfer",
                        counterAccountId: "",
                      }))
                    }
                  >
                    <option value="transfer">Transfer between money accounts</option>
                    <option value="charge">Bank charge</option>
                  </select>
                </label>
                <label>
                  From account
                  <select
                    {...fe.field("accountId")} aria-label="Money movement from"
                    value={transaction.accountId}
                    onChange={(e) =>
                      setTransaction((v) => ({
                        ...v,
                        accountId: e.target.value,
                        counterAccountId: "",
                      }))
                    }
                    required
                  >
                    {finance.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                {fe.error("accountId")}</label>
                <label>
                  {transaction.kind === "transfer" ? "To account" : "Expense account"}
                  <select
                    {...fe.field("counterAccountId")} aria-label="Money movement counter account"
                    value={transaction.counterAccountId}
                    onChange={(e) =>
                      setTransaction((v) => ({ ...v, counterAccountId: e.target.value }))
                    }
                    required
                  >
                    <option value="">Select account</option>
                    {counterAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                {fe.error("counterAccountId")}</label>
                <label>
                  Amount
                  <Input
                    {...fe.field("amount")} aria-label="Money movement amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={transaction.amount}
                    onChange={(e) =>
                      setTransaction((v) => ({ ...v, amount: Number(e.target.value) }))
                    }
                    required
                  />
                {fe.error("amount")}</label>
                <label>
                  Date
                  <Input
                    {...fe.field("date")} aria-label="Money movement date"
                    type="date"
                    value={transaction.date}
                    onChange={(e) => setTransaction((v) => ({ ...v, date: e.target.value }))}
                    required
                  />
                {fe.error("date")}</label>
                <label>
                  Reference
                  <Input
                    {...fe.field("reference")} aria-label="Money movement reference"
                    value={transaction.reference}
                    onChange={(e) => setTransaction((v) => ({ ...v, reference: e.target.value }))}
                    maxLength={120}
                  />
                {fe.error("reference")}</label>
              </div>
            )}
            {dialog === "import" && (
              <>
                <Input
                  aria-label="Statement file"
                  type="file"
                  accept=".csv,.xlsx"
                  disabled={fileBusy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void readFile(file);
                  }}
                />
                {!!grid.length && (
                  <>
                    <div className="finance-form-grid">
                      {[
                        { key: "date", label: "Date column" },
                        { key: "amount", label: "Signed amount column" },
                        { key: "debit", label: "Money out / debit column" },
                        { key: "credit", label: "Money in / credit column" },
                        { key: "description", label: "Description column" },
                        { key: "reference", label: "Reference column" },
                      ].map((field) => (
                        <label key={field.key}>
                          {field.label}
                          <select
                            value={mapping[field.key as keyof ImportMapping]}
                            onChange={(e) => {
                              setMapping((v) => ({ ...v, [field.key]: e.target.value }));
                              setRows([]);
                            }}
                          >
                            <option value="">Not selected</option>
                            {grid[0]?.map((header, i) => (
                              <option key={i} value={String(header)}>
                                {String(header)}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                    <Button type="button" variant="outline" onClick={preview}>
                      <EyeIcon />
                      Preview transactions
                    </Button>
                  </>
                )}
                {!!rows.length && (
                  <>
                    <p className="text-sm">
                      {rows.length} transactions · net movement{" "}
                      {formatMoney(
                        rows.reduce((sum, r) => sum.plus(r.amount), new Decimal(0)).toNumber(),
                        currency,
                      )}
                    </p>
                    <div className="data-table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Description</th>
                            <th>Reference</th>
                            <th>Signed amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.slice(0, 5).map((row, i) => (
                            <tr key={i}>
                              <td>{row.date}</td>
                              <td>{row.description}</td>
                              <td>{row.reference}</td>
                              <td>{formatMoney(row.amount, currency)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
                <div className="finance-form-grid">
                  <label>
                    Money account
                    <select
                      {...fe.field("accountId")} aria-label="Statement account"
                      value={statement.accountId}
                      onChange={(e) => setStatement((v) => ({ ...v, accountId: e.target.value }))}
                      required
                    >
                      {finance.accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  {fe.error("accountId")}</label>
                  <label>
                    Statement name
                    <Input
                      {...fe.field("name")} value={statement.name}
                      onChange={(e) => setStatement((v) => ({ ...v, name: e.target.value }))}
                      required
                    />
                  {fe.error("name")}</label>
                  <label>
                    From
                    <Input
                      type="date"
                      {...fe.field("from")} aria-label="Statement from date"
                      value={statement.from}
                      max={statement.to}
                      onChange={(e) => setStatement((v) => ({ ...v, from: e.target.value }))}
                      required
                    />
                  {fe.error("from")}</label>
                  <label>
                    To
                    <Input
                      type="date"
                      {...fe.field("to")} aria-label="Statement to date"
                      value={statement.to}
                      min={statement.from}
                      onChange={(e) => setStatement((v) => ({ ...v, to: e.target.value }))}
                      required
                    />
                  {fe.error("to")}</label>
                  <label>
                    Opening balance
                    <Input
                      {...fe.field("openingBalance")} aria-label="Statement opening balance"
                      type="number"
                      step="0.01"
                      value={statement.openingBalance}
                      onChange={(e) =>
                        setStatement((v) => ({ ...v, openingBalance: e.target.value }))
                      }
                      required
                    />
                  {fe.error("openingBalance")}</label>
                  <label>
                    Closing balance
                    <Input
                      {...fe.field("closingBalance")} aria-label="Statement closing balance"
                      type="number"
                      step="0.01"
                      value={statement.closingBalance}
                      onChange={(e) =>
                        setStatement((v) => ({ ...v, closingBalance: e.target.value }))
                      }
                      required
                    />
                  {fe.error("closingBalance")}</label>
                </div>
              </>
            )}
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            {fe.summary}
            <Button
              type="submit"
              disabled={busy || fileBusy || (dialog === "import" && !rows.length)}
            >
              {dialog === "import" ? <Upload /> : <Check />}
              {dialog === "import"
                ? "Import statement"
                : dialog === "account"
                  ? "Create account"
                  : "Post movement"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <PostingConfirm
        open={confirm !== null}
        title={confirm?.title ?? ""}
        {...(confirm?.description ? { description: confirm.description } : {})}
        rows={confirm?.rows ?? []}
        confirmLabel={confirm?.label ?? "Confirm"}
        busy={busy}
        onConfirm={() => void confirm?.run()}
        onCancel={() => setConfirm(null)}
      />
    </>
  );
}
function EyeIcon() {
  return <Landmark />;
}
