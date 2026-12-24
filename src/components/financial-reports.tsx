import { useState } from "react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { readFinancialReports } from "@/lib/books-advanced.functions";
import { num, previousPeriod, rowsOf, type Row } from "@/lib/books-advanced";
import { deliverFile } from "./books-list";
import Decimal from "decimal.js";
import { FileChartColumn, Eye, Download } from "lucide-react";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { ageingBuckets, type AgeingRow, type FinanceWorkspace } from "@/lib/books-finance";
import { partyStatementOptions } from "@/lib/books-finance.queries";
import { formatMoney, accountTypeLabels } from "@/lib/books";
import type { BooksData } from "./supplier-bill-editor";
function sum(values: number[]) {
  return values.reduce((total, value) => total.plus(value), new Decimal(0)).toNumber();
}
function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows
    .map((row) => row.map((value) => {
      const text = String(value);
      const safe = typeof value === "string" && /^[\s]*[=+@-]/.test(text) ? `'${text}` : text;
      return `"${safe.replaceAll('"', '""')}"`;
    }).join(","))
    .join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${name}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
export function FinancialReports({
  organisationId,
  legalEntityId,
  currency,
  finance,
  base,
  from,
  to,
  reportPage,
  onReport,
  onDrill,
}: {
  organisationId: string;
  legalEntityId: string;
  currency: string;
  finance: FinanceWorkspace;
  base: BooksData;
  from: string;
  to: string;
  reportPage:string;
  onReport:(tab:string)=>void;
  onDrill?: (accountId: string, sinceStart: boolean) => void;
}) {
  const [compare, setCompare] = useState(false);
  const previous = previousPeriod(from, to);
  const readReports = useServerFn(readFinancialReports);
  const earlier = useQuery({
    queryKey: ["organisation", organisationId, "books", legalEntityId, "reports-compare", previous.from, previous.to],
    queryFn: () => readReports({ data: { organisationId, legalEntityId, from: previous.from, to: previous.to } }),
    enabled: compare,
    staleTime: 30_000,
  });
  const before = (group: "income" | "balanceSheet", id: string) => num(rowsOf((earlier.data?.[group] ?? {}) as Row).find((row) => row["id"] === id), "amount");
  const beforeTotal = (group: "income" | "balanceSheet", key: string) => num((earlier.data?.[group] ?? {}) as Row, key);
  const comparing = compare && Boolean(earlier.data);
  const accountCell = (id: string, label: string, sinceStart: boolean) =>
    onDrill ? (
      <Button variant="link" title="See the entries behind this figure" onClick={() => onDrill(id, sinceStart)}>
        {label}
      </Button>
    ) : (
      label
    );
  const report = ["income","balance","cashflow","receivables","payables","statements"].includes(reportPage) ? reportPage : "income";
  const setReport=onReport;
  const [statement, setStatement] = useState<{
    partyId: string;
    kind: "customer" | "supplier";
    name: string;
  } | null>(null);
  const [partyId, setPartyId] = useState("");
  const [partyKind, setPartyKind] = useState<"customer" | "supplier">("customer");
  const reports = finance.reports;
  const options = [
    { id: "income", label: "Profit and loss" },
    { id: "balance", label: "Balance sheet" },
    { id: "cashflow", label: "Cash flow" },
    { id: "receivables", label: "Receivable ageing" },
    { id: "payables", label: "Payable ageing" },
    { id: "statements", label: "Party statements" },
  ];
  const title = options.find((o) => o.id === report)?.label ?? "Financial report";
  const statementParties = base.customers.filter((p) => p.kind === partyKind || p.kind === "both");
  const ageRows = report === "receivables" ? reports.receivableAgeing : reports.payableAgeing;
  function reportRows() {
    let rows: (string | number)[][] = [
      ["Vermaak Books", title],
      ["Currency", currency],
      ["From", from, "To", to],
    ];
    if (report === "income")
      rows.push(
        ["Code", "Account", "Classification", "Amount"],
        ...reports.income.rows.map((r) => [r.code, r.name, r.type, r.amount]),
        ["Gross profit", reports.income.grossProfit],
        ["Net profit", reports.income.netProfit],
      );
    if (report === "balance")
      rows.push(
        ["Code", "Account", "Classification", "Amount"],
        ...reports.balanceSheet.rows.map((r) => [r.code, r.name, r.type, r.amount]),
        ["Accumulated earnings", reports.balanceSheet.earnings],
        ["Assets", reports.balanceSheet.assets],
        ["Liabilities", reports.balanceSheet.liabilities],
        ["Total equity", reports.balanceSheet.totalEquity],
        ["Difference", reports.balanceSheet.difference],
      );
    if (report === "cashflow")
      rows.push(
        ["Opening cash", reports.cashFlow.opening],
        ["Operating activities", reports.cashFlow.operating],
        ["Investing activities", reports.cashFlow.investing],
        ["Financing activities", reports.cashFlow.financing],
        ["Net change", reports.cashFlow.netChange],
        ["Closing cash", reports.cashFlow.closing],
      );
    if (report === "receivables" || report === "payables")
      rows.push(
        ["Party", "Reference", "Due date", "Days overdue", "Outstanding"],
        ...ageRows.map((r) => [r.partyName, r.reference, r.dueDate, r.daysOverdue, r.outstanding]),
      );
    return rows;
  }
  const fileName = `vermaak-${report}-${to}`;
  function exportReport() {
    downloadCsv(fileName, reportRows());
  }
  async function exportXlsx() {
    try {
      const { default: writeExcelFile } = await import("write-excel-file/browser");
      const blob = await writeExcelFile(reportRows().map((row) => row.map((value) => ({ value })))).toBlob();
      await deliverFile(blob, `${fileName}.xlsx`);
    } catch {
      toast.error("The spreadsheet could not be created");
    }
  }
  async function exportPdf() {
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      const rows = reportRows();
      const pdf = new jsPDF({ unit: "mm", format: "a4" });
      pdf.setFont("helvetica", "bold").setFontSize(14).text(`${base.settings?.business_name || "Vermaak Books"}`, 14, 16);
      pdf.setFont("helvetica", "normal").setFontSize(11).text(`${title} · ${from} to ${to} · ${currency}`, 14, 23);
      autoTable(pdf, { startY: 29, body: rows.slice(3).map((row) => row.map((value) => (typeof value === "number" ? formatMoney(value, currency) : String(value)))), styles: { fontSize: 9, cellPadding: 2 }, margin: { left: 14, right: 14 } });
      pdf.setFontSize(8).setTextColor(110).text("From finalised entries only.", 14, 288);
      await deliverFile(pdf.output("blob"), `${fileName}.pdf`);
    } catch {
      toast.error("The PDF could not be created");
    }
  }
  return (
    <section className="report-section">
      <div className="finance-toolbar">
        <select
          aria-label="Financial report"
          value={report}
          onChange={(e) => setReport(e.target.value)}
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
        {report !== "statements" && (
          <Button variant="outline" onClick={exportReport}>
            <Download />
            Export CSV
          </Button>
        )}
        {report !== "statements" && (
          <>
            <Button variant="outline" onClick={() => void exportXlsx()}>
              <Download />
              Excel
            </Button>
            <Button variant="outline" onClick={() => void exportPdf()}>
              <Download />
              PDF
            </Button>
          </>
        )}
        {(report === "income" || report === "balance") && (
          <label className="settings-checkbox">
            <input type="checkbox" checked={compare} onChange={(event) => setCompare(event.target.checked)} />
            <span>Compare with {report === "income" ? `${previous.from} to ${previous.to}` : `balance on ${previous.to}`}</span>
          </label>
        )}
      </div>
      <div className="section-title my-5">
        <h2>{title}</h2>
        <span className="neutral-tag">
          {report === "balance" || report === "receivables" || report === "payables"
            ? `As at ${to}`
            : `${from} to ${to}`}{" "}
          · {currency}
        </span>
      </div>
      {report === "income" && (
        <>
          <div className="finance-summary">
            <span>
              Revenue<strong>{formatMoney(reports.income.revenue, currency)}</strong>
            </span>
            <span>
              Gross profit<strong>{formatMoney(reports.income.grossProfit, currency)}</strong>
            </span>
            <span>
              Net profit<strong>{formatMoney(reports.income.netProfit, currency)}</strong>
            </span>
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Classification</th>
                  <th>Account</th>
                  <th>Amount</th>
                  {comparing && <th>Previous period</th>}
                  {comparing && <th>Change</th>}
                </tr>
              </thead>
              <tbody>
                {reports.income.rows.map((r) => (
                  <tr key={r.id}>
                    <td>{accountTypeLabels[r.type as keyof typeof accountTypeLabels] ?? r.type}</td>
                    <td>{accountCell(r.id, `${r.code} · ${r.name}`, false)}</td>
                    <td>{formatMoney(r.amount, currency)}</td>
                    {comparing && <td>{formatMoney(before("income", r.id), currency)}</td>}
                    {comparing && <td>{formatMoney(r.amount - before("income", r.id), currency)}</td>}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Net profit / loss</td>
                  <td>{formatMoney(reports.income.netProfit, currency)}</td>
                  {comparing && <td>{formatMoney(beforeTotal("income", "netProfit"), currency)}</td>}
                  {comparing && <td>{formatMoney(reports.income.netProfit - beforeTotal("income", "netProfit"), currency)}</td>}
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
      {report === "balance" && (
        <>
          <div className="finance-summary">
            <span>
              Assets<strong>{formatMoney(reports.balanceSheet.assets, currency)}</strong>
            </span>
            <span>
              Liabilities<strong>{formatMoney(reports.balanceSheet.liabilities, currency)}</strong>
            </span>
            <span>
              Equity incl. earnings
              <strong>{formatMoney(reports.balanceSheet.totalEquity, currency)}</strong>
            </span>
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Classification</th>
                  <th>Account</th>
                  <th>Balance</th>
                </tr>
              </thead>
              <tbody>
                {reports.balanceSheet.rows.map((r) => (
                  <tr key={r.id}>
                    <td>{accountTypeLabels[r.type as keyof typeof accountTypeLabels] ?? r.type}</td>
                    <td>{accountCell(r.id, `${r.code} · ${r.name}`, true)}{comparing && <small className="table-secondary">On {previous.to}: {formatMoney(before("balanceSheet", r.id), currency)}</small>}</td>
                    <td>{formatMoney(r.amount, currency)}</td>
                  </tr>
                ))}
                <tr>
                  <td>Equity</td>
                  <td>Accumulated posted earnings</td>
                  <td>{formatMoney(reports.balanceSheet.earnings, currency)}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Assets − liabilities − equity</td>
                  <td>{formatMoney(reports.balanceSheet.difference, currency)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {reports.balanceSheet.difference !== 0 && (
            <p className="form-error" role="alert">
              The balance sheet does not balance. Review the underlying journals.
            </p>
          )}
        </>
      )}
      {report === "cashflow" && (
        <>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Direct cash flow</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { label: "Opening cash and cash equivalents", value: reports.cashFlow.opening },
                  { label: "Operating activities", value: reports.cashFlow.operating },
                  { label: "Investing activities", value: reports.cashFlow.investing },
                  { label: "Financing activities", value: reports.cashFlow.financing },
                  { label: "Net change in cash", value: reports.cashFlow.netChange },
                ].map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td>{formatMoney(row.value, currency)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Closing cash and cash equivalents</td>
                  <td>{formatMoney(reports.cashFlow.closing, currency)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="text-xs text-muted-foreground mt-3">
            Internal money transfers are excluded from net cash flow. Supplier payments for non-cash
            assets are investing outflows; their VAT is an operating outflow. Financing transactions
            are not yet supported.
          </p>
        </>
      )}
      {(report === "receivables" || report === "payables") && (
        <Ageing
          rows={ageRows}
          currency={currency}
          onStatement={(row) =>
            setStatement({
              partyId: row.partyId,
              kind: report === "receivables" ? "customer" : "supplier",
              name: row.partyName,
            })
          }
        />
      )}
      {report === "statements" && (
        <div className="finance-form-grid">
          <label>
            Party type
            <select
              aria-label="Statement party type"
              value={partyKind}
              onChange={(e) => {
                setPartyKind(e.target.value === "supplier" ? "supplier" : "customer");
                setPartyId("");
              }}
            >
              <option value="customer">Customer</option>
              <option value="supplier">Supplier</option>
            </select>
          </label>
          <label>
            Party
            <select
              aria-label="Statement party"
              value={partyId}
              onChange={(e) => setPartyId(e.target.value)}
            >
              <option value="">Select party</option>
              {statementParties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <Button
            disabled={!partyId}
            onClick={() =>
              setStatement({
                partyId,
                kind: partyKind,
                name: base.customers.find((p) => p.id === partyId)?.name ?? "Party",
              })
            }
          >
            <Eye />
            Open statement
          </Button>
        </div>
      )}
      {statement && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setStatement(null);
          }}
        >
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogTitle>
              {statement.name} · {statement.kind} statement
            </DialogTitle>
            <DialogDescription>
              {from} to {to} · {currency}
            </DialogDescription>
            <PartyStatement
              organisationId={organisationId}
              legalEntityId={legalEntityId}
              {...statement}
              from={from}
              to={to}
              currency={currency}
            />
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
function Ageing({
  rows,
  currency,
  onStatement,
}: {
  rows: AgeingRow[];
  currency: string;
  onStatement: (row: AgeingRow) => void;
}) {
  const buckets = ageingBuckets(rows);
  return (
    <>
      <div className="finance-summary">
        {["Not overdue", "1–30 days", "31–60 days", "61–90 days", "Over 90 days"].map(
          (label, i) => (
            <span key={label}>
              {label}
              <strong>{formatMoney(buckets[i] ?? 0, currency)}</strong>
            </span>
          ),
        )}
      </div>
      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Party</th>
              <th>Document</th>
              <th>Due date</th>
              <th>Days overdue</th>
              <th>Outstanding</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.partyName}</td>
                <td>{row.reference}</td>
                <td>{row.dueDate}</td>
                <td>{row.daysOverdue}</td>
                <td>{formatMoney(row.outstanding, currency)}</td>
                <td>
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Open party statement"
                    aria-label={`Statement for ${row.partyName}`}
                    onClick={() => onStatement(row)}
                  >
                    <Eye />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}>Total outstanding</td>
              <td>{formatMoney(sum(rows.map((r) => r.outstanding)), currency)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
        {!rows.length && (
          <div className="empty-state">
            <FileChartColumn />
            <h3>No outstanding balances at this date</h3>
          </div>
        )}
      </div>
    </>
  );
}
function PartyStatement({
  organisationId,
  legalEntityId,
  partyId,
  kind,
  name,
  from,
  to,
  currency,
}: {
  organisationId: string;
  legalEntityId: string;
  partyId: string;
  kind: "customer" | "supplier";
  name: string;
  from: string;
  to: string;
  currency: string;
}) {
  const { data } = useSuspenseQuery(
    partyStatementOptions({ organisationId, legalEntityId, partyId, kind, from, to }),
  );
  return (
    <>
      <div className="finance-summary">
        <span>
          Opening balance<strong>{formatMoney(data.opening, currency)}</strong>
        </span>
        <span>
          Closing balance<strong>{formatMoney(data.closing, currency)}</strong>
        </span>
      </div>
      <Button
        variant="outline"
        onClick={() =>
          downloadCsv(`vermaak-statement-${to}`, [
            [name, kind, currency],
            ["Opening balance", data.opening],
            ["Date", "Journal", "Memo", "Debit", "Credit", "Balance"],
            ...data.rows.map((r) => [r.date, r.reference, r.memo, r.debit, r.credit, r.balance]),
            ["Closing balance", data.closing],
          ])
        }
      >
        <Download />
        Export CSV
      </Button>
      <div className="data-table-wrap mt-4">
        <table className="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Journal</th>
              <th>Memo</th>
              <th>Debit</th>
              <th>Credit</th>
              <th>Balance</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.id}>
                <td>{r.date}</td>
                <td>{r.reference}</td>
                <td>{r.memo}</td>
                <td>{formatMoney(r.debit, currency)}</td>
                <td>{formatMoney(r.credit, currency)}</td>
                <td>{formatMoney(r.balance, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.rows.length && (
          <div className="empty-state">
            <h3>No movements in this period</h3>
          </div>
        )}
      </div>
    </>
  );
}
