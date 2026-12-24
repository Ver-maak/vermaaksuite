import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { ZodTypeAny } from "zod";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useFormErrors } from "@/hooks/use-form-errors";
import { readBooksAdvanced, runBooksAdvanced } from "@/lib/books-advanced.functions";
import { logSystemEvent } from "@/lib/admin.functions";
import type { AdvancedAction, AdvancedView, Row } from "@/lib/books-advanced";
import { PostingConfirm, type ConfirmRow } from "./posting-confirm";
import { CardTables, Pager } from "./books-list";

export type Scope = { organisationId: string; legalEntityId: string };
export type Account = { id: string; code: string; name: string; active: boolean; account_type: string; system_key: string | null; cash_equivalent: boolean };
export type Party = { id: string; name: string; kind: string };
export const booksRoot = (scope: Scope) => ["organisation", scope.organisationId, "books", scope.legalEntityId] as const;

/** One of the Phase 4 Books pages, loaded for the open organisation and legal entity. */
export function useBooksView(scope: Scope, view: AdvancedView, params: Record<string, string | number> = {}, enabled = true) {
  const read = useServerFn(readBooksAdvanced);
  return useQuery({ queryKey: [...booksRoot(scope), "advanced", view, params], queryFn: () => read({ data: { ...scope, view, params } }), staleTime: 5_000, enabled });
}
/** Runs a Books action, then refreshes every Books figure on screen. */
export function useBooksAction(scope: Scope) {
  const run = useServerFn(runBooksAdvanced);
  const report = useServerFn(logSystemEvent);
  const client = useQueryClient();
  return async (action: AdvancedAction, payload: Record<string, unknown>) => {
    try {
      const result = await run({ data: { ...scope, action, payload } });
      await client.invalidateQueries({ queryKey: booksRoot(scope) });
      return result;
    } catch (cause) {
      // Tells the operations team an action failed: the action name and reason only, never what was typed.
      void report({ data: { kind: "failed_action", organisationId: scope.organisationId, message: cause instanceof Error ? cause.message : "Action failed", where: `books:${action}` } }).catch(() => undefined);
      throw cause;
    }
  };
}

export type Field = { name: string; label: string; type?: "text" | "number" | "date" | "select" | "textarea" | "checkbox"; options?: readonly (readonly [string, string])[]; hint?: string; placeholder?: string };
type Values = Record<string, string | number | boolean>;
/**
 * A dialog form checked through the shared field-error hook. When `confirm` is given, the
 * shared confirmation with date, party and total is shown before anything irreversible runs.
 */
export function ActionDialog({ title, description, fields, initial, schema, submitLabel, confirm, onSubmit, onClose, children, onChange }: {
  title: string;
  description: string;
  fields: Field[];
  initial: Values;
  schema: ZodTypeAny;
  submitLabel: string;
  confirm?: (values: Values) => { title: string; rows: ConfirmRow[]; label: string; description?: string };
  onSubmit: (values: Record<string, unknown>) => Promise<string | void>;
  onClose: () => void;
  children?: (values: Values, set: (changes: Values) => void) => ReactNode;
  onChange?: (values: Values) => void;
}) {
  const fe = useFormErrors();
  const [values, setValues] = useState<Values>(initial);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Record<string, unknown> | null>(null);
  const set = (changes: Values) => {
    const next = { ...values, ...changes };
    setValues(next);
    onChange?.(next);
  };
  async function run(valid: Record<string, unknown>) {
    setBusy(true);
    try {
      const message = await onSubmit(valid);
      toast.success(message || "Saved");
      setPending(null);
      onClose();
    } catch (cause) {
      setPending(null);
      fe.fail(cause, "This could not be completed. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const prompt = pending && confirm ? confirm(values) : null;
  return (
    <>
      <Dialog open={!pending} onOpenChange={(open) => !open && !busy && !pending && onClose()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
          <form
            className="platform-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              const valid = fe.check(schema, values) as Record<string, unknown> | null;
              if (!valid) return;
              if (confirm) setPending(valid);
              else void run(valid);
            }}
          >
            <div className="books-form-grid">
              {fields.map((field) => {
                const value = values[field.name];
                const props = fe.field(field.name);
                if (field.type === "checkbox")
                  return (
                    <label key={field.name} className="settings-checkbox kit-wide">
                      <input type="checkbox" checked={Boolean(value)} onChange={(event) => set({ [field.name]: event.target.checked })} />
                      <span>{field.label}</span>
                    </label>
                  );
                return (
                  <label key={field.name} className={field.type === "textarea" ? "kit-wide" : ""}>
                    {field.label}
                    {field.type === "select" ? (
                      <select aria-label={field.label} {...props} value={String(value ?? "")} onChange={(event) => set({ [field.name]: event.target.value })}>
                        {(field.options ?? []).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    ) : field.type === "textarea" ? (
                      <textarea aria-label={field.label} rows={3} {...props} value={String(value ?? "")} placeholder={field.placeholder} onChange={(event) => set({ [field.name]: event.target.value })} />
                    ) : (
                      <Input
                        aria-label={field.label}
                        type={field.type ?? "text"}
                        {...(field.type === "number" ? { min: "0", step: "0.01", inputMode: "decimal" as const } : {})}
                        {...props}
                        value={String(value ?? "")}
                        placeholder={field.placeholder}
                        onChange={(event) => set({ [field.name]: event.target.value })}
                      />
                    )}
                    {field.hint && <small className="field-hint">{field.hint}</small>}
                    {fe.error(field.name)}
                  </label>
                );
              })}
            </div>
            {children?.(values, set)}
            {fe.summary}
            <div className="form-actions">
              <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? <LoaderCircle className="animate-spin" /> : null}
                {submitLabel}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {prompt && pending && (
        <PostingConfirm open title={prompt.title} {...(prompt.description ? { description: prompt.description } : {})} rows={prompt.rows} confirmLabel={prompt.label} busy={busy} onConfirm={() => void run(pending)} onCancel={() => setPending(null)} />
      )}
    </>
  );
}

export type Column = { head: string; cell: (row: Row) => ReactNode };
/** A list with loading, error and empty states, shown as cards on phones. */
export function DataList({ query, columns, rows, empty, emptyHint, page, total, onPage, icon }: {
  query: { isPending: boolean; isError: boolean; error: Error | null; refetch: () => unknown };
  columns: Column[];
  rows: Row[];
  empty: string;
  emptyHint: string;
  page?: number;
  total?: number;
  onPage?: (page: number) => void;
  icon?: ReactNode;
}) {
  if (query.isPending)
    return (
      <div className="empty-state" role="status">
        <LoaderCircle className="animate-spin" />
        <p>Loading…</p>
      </div>
    );
  if (query.isError)
    return (
      <div className="empty-state">
        <p role="alert">{query.error?.message ?? "This could not be loaded."}</p>
        <Button variant="outline" onClick={() => query.refetch()}>
          Try again
        </Button>
      </div>
    );
  return (
    <CardTables>
      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.head}>{column.head === "Actions" ? <span className="sr-only">Actions</span> : column.head}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={typeof row["id"] === "string" ? row["id"] : index}>
                {columns.map((column) => (
                  <td key={column.head}>{column.cell(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <div className="empty-state">
            {icon}
            <h3>{empty}</h3>
            <p>{emptyHint}</p>
          </div>
        )}
      </div>
      {onPage && <Pager page={page ?? 0} pageSize={50} total={total ?? rows.length} onPage={onPage} />}
    </CardTables>
  );
}
/** Asks for a reason, then shows the shared confirmation before reversing or closing. */
export function ReasonDialog({ title, description, label, schema, base, rows, onRun, onClose }: {
  title: string;
  description: string;
  label: string;
  schema: ZodTypeAny;
  base: Record<string, string>;
  rows: ConfirmRow[];
  onRun: (valid: Record<string, unknown>) => Promise<string | void>;
  onClose: () => void;
}) {
  return (
    <ActionDialog
      title={title}
      description={description}
      fields={[{ name: "reason", label: "Reason", type: "textarea", placeholder: "Why is this needed?" }]}
      initial={{ ...base, reason: "" }}
      schema={schema}
      submitLabel="Continue"
      confirm={(values) => ({ title, label, rows: [...rows, { label: "Reason", value: String(values["reason"]) }], description })}
      onSubmit={onRun}
      onClose={onClose}
    />
  );
}
export const accountOptions = (accounts: Account[], test: (account: Account) => boolean, blank: string) =>
  [["", blank] as const, ...accounts.filter((account) => account.active && test(account)).map((account) => [account.id, `${account.code} · ${account.name}`] as const)];
export const isMoney = (account: Account) => account.cash_equivalent || ["bank", "cash", "mobile_money"].includes(account.system_key ?? "");
export const isExpense = (account: Account) => !account.system_key && !isMoney(account) && ["cost_of_sales", "operating_expense", "other_expense", "asset"].includes(account.account_type);
export const isIncome = (account: Account) => ["revenue", "other_income"].includes(account.account_type);
export const statusTag = (label: string, tone: "good" | "warn" | "muted" = "muted") => <span className={`neutral-tag tone-${tone}`}>{label}</span>;
