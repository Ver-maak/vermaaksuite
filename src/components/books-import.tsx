import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Download, LoaderCircle, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/books";
import { parseCsvGrid } from "@/lib/books-finance";
import { guessMapping, importAmount, importSpecs, importTemplate, openingTotals, readImportRows, type ImportContext, type ImportKind } from "@/lib/books-daily";
import { importItems, importParties, postOpeningBalances } from "@/lib/books-daily.functions";
import { deliverFile } from "./books-list";
import { PostingConfirm } from "./posting-confirm";
import { useBooksToday } from "./books-zone";

/** Upload a CSV or Excel file, match its columns, check every row, then import the good ones. */
export function ImportDialog({
  scope,
  kind,
  context,
  currency = "UGX",
  onClose,
  onDone,
}: {
  scope: { organisationId: string; legalEntityId: string };
  kind: ImportKind;
  context: ImportContext;
  currency?: string;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const spec = importSpecs[kind];
  const today = useBooksToday();
  const [grid, setGrid] = useState<unknown[][]>([]);
  const [mapping, setMapping] = useState<Record<string, number>>({});
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState(today);
  const [confirm, setConfirm] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const parties = useServerFn(importParties);
  const items = useServerFn(importItems);
  const opening = useServerFn(postOpeningBalances);
  const headers = grid[0] ?? [];
  const rows = grid.length ? readImportRows(grid, mapping, kind, context) : [];
  const good = rows.filter((row) => !row.errors.length);
  const bad = rows.filter((row) => row.errors.length);
  const totals = openingTotals(rows);
  const missing = spec.columns.filter((column) => column.required && (mapping[column.key] ?? -1) < 0);
  const ready = kind === "opening" ? rows.length >= 2 && !bad.length && totals.balanced : good.length > 0;

  async function read(file: File) {
    setError("");
    setBusy(true);
    try {
      if (file.size > 5_000_000) throw new Error("This file is larger than 5 MB. Split it into smaller files.");
      let next: unknown[][];
      if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        next = (await readSheet(file, 1)) as unknown[][];
      } else if (/\.csv$/i.test(file.name)) next = parseCsvGrid(await file.text());
      else throw new Error("Choose a .csv or .xlsx file.");
      if (next.length < 2) throw new Error("This file has no data rows under its heading row.");
      if (next.length > 2001) throw new Error("This file has more than 2,000 rows. Split it into smaller files.");
      setGrid(next);
      setMapping(guessMapping(next[0] ?? [], kind));
      setFileName(file.name);
    } catch (cause) {
      setGrid([]);
      setFileName("");
      setError(cause instanceof Error ? cause.message : "This file could not be read.");
    } finally {
      setBusy(false);
    }
  }
  async function run() {
    setBusy(true);
    setError("");
    try {
      if (kind === "opening") {
        await opening({ data: { ...scope, date, idempotencyKey: key, lines: rows.map((row) => ({ accountId: row.accountId ?? "", debit: importAmount(row.values["debit"] ?? ""), credit: importAmount(row.values["credit"] ?? "") })) } });
        toast.success("Opening balances posted");
      } else {
        const result =
          kind === "items"
            ? await items({ data: { ...scope, rows: good.map((row) => ({ name: row.values["name"] ?? "", description: row.values["description"] ?? "", kind: (row.values["kind"] ?? "").toLowerCase(), unitPrice: importAmount(row.values["unitPrice"] ?? ""), accountCode: row.values["accountCode"] ?? "", taxCode: row.values["taxCode"] ?? "" })) } })
            : await parties({ data: { organisationId: scope.organisationId, kind: kind === "customers" ? "customer" : "supplier", rows: good.map((row) => ({ name: row.values["name"] ?? "", email: row.values["email"] ?? "", telephone: row.values["telephone"] ?? "", taxId: row.values["taxId"] ?? "", billingAddress: row.values["billingAddress"] ?? "" })) } });
        toast.success(`${result.added} added${result.skipped ? `, ${result.skipped} skipped because the name already exists` : ""}`);
      }
      await onDone();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The import failed. Nothing was added.");
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }
  return (
    <Dialog open onOpenChange={(value) => !value && !busy && onClose()}>
      <DialogContent className="invoice-dialog">
        <DialogTitle>Import {spec.title}</DialogTitle>
        <DialogDescription>
          {kind === "opening"
            ? "One line per account with a debit or a credit. Total debits must equal total credits before anything is posted."
            : "Upload a CSV or Excel file. Rows with problems are listed and left out; the rest are added."}
        </DialogDescription>
        <div className="import-steps">
          <div className="import-step">
            <strong>1. Get the template</strong>
            <Button variant="outline" onClick={() => void deliverFile(new Blob([importTemplate(kind)], { type: "text/csv;charset=utf-8" }), `${kind}-template.csv`)}>
              <Download />
              Download template
            </Button>
          </div>
          <div className="import-step">
            <strong>2. Choose your file</strong>
            <label className="import-file">
              {busy && !grid.length ? <LoaderCircle className="animate-spin" /> : <Upload />}
              <span>{fileName || "Choose a .csv or .xlsx file"}</span>
              <input
                type="file"
                accept=".csv,.xlsx"
                aria-label="Import file"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void read(file);
                  event.target.value = "";
                }}
              />
            </label>
          </div>
        </div>
        {grid.length > 0 && (
          <>
            <h3 className="import-heading">3. Match your columns</h3>
            <div className="import-mapping">
              {spec.columns.map((column) => (
                <label key={column.key}>
                  {column.label}
                  {column.required ? " (required)" : ""}
                  <select aria-label={`Column for ${column.label}`} value={mapping[column.key] ?? -1} onChange={(event) => setMapping({ ...mapping, [column.key]: Number(event.target.value) })}>
                    <option value={-1}>Not in my file</option>
                    {headers.map((header, index) => (
                      <option key={index} value={index}>
                        {String(header ?? "") || `Column ${index + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {kind === "opening" && (
              <label className="import-date">
                Opening date
                <Input type="date" aria-label="Opening date" value={date} onChange={(event) => setDate(event.target.value)} />
              </label>
            )}
            <h3 className="import-heading">4. Check the rows</h3>
            <p className="import-summary" role="status">
              {rows.length} {rows.length === 1 ? "row" : "rows"} read · {good.length} ready · {bad.length} with problems
              {kind === "opening" && (
                <>
                  {" "}
                  · Debits {formatMoney(totals.debit, currency)} · Credits {formatMoney(totals.credit, currency)} ·{" "}
                  <strong className={totals.balanced ? "balanced" : "unbalanced"}>{totals.balanced ? "Balanced" : `Out by ${formatMoney(Math.abs(totals.debit - totals.credit), currency)}`}</strong>
                </>
              )}
            </p>
            {missing.length > 0 && <p className="form-error" role="alert">Choose the column for: {missing.map((column) => column.label).join(", ")}.</p>}
            {bad.length > 0 && (
              <ul className="import-errors" aria-label="Rows with problems">
                {bad.slice(0, 50).map((row) => (
                  <li key={row.line}>
                    <strong>Row {row.line}</strong>
                    {row.errors.join(". ")}.
                  </li>
                ))}
                {bad.length > 50 && <li>…and {bad.length - 50} more rows with problems.</li>}
              </ul>
            )}
            <div className="import-preview">
              <table>
                <thead>
                  <tr>
                    <th>Row</th>
                    {spec.columns.map((column) => (
                      <th key={column.key}>{column.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 8).map((row) => (
                    <tr key={row.line} className={row.errors.length ? "invalid" : ""}>
                      <td>{row.line}</td>
                      {spec.columns.map((column) => (
                        <td key={column.key}>{row.values[column.key]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > 8 && <p className="list-count">Showing the first 8 of {rows.length} rows.</p>}
          </>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button disabled={busy || !ready} onClick={() => (kind === "opening" ? setConfirm(true) : void run())}>
            {busy && grid.length ? <LoaderCircle className="animate-spin" /> : null}
            {kind === "opening" ? "Post opening balances" : `Import ${good.length} ${good.length === 1 ? "row" : "rows"}`}
          </Button>
        </div>
        <PostingConfirm
          open={confirm}
          title="Post these opening balances?"
          description="Opening balances can be posted once for each legal entity and cannot be edited afterwards."
          rows={[
            { label: "Opening date", value: date },
            { label: "Accounts", value: String(rows.length) },
            { label: "Total", value: formatMoney(totals.debit, currency) },
          ]}
          confirmLabel="Post opening balances"
          busy={busy}
          onConfirm={() => void run()}
          onCancel={() => setConfirm(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
