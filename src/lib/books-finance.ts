import { z } from "zod";
import Decimal from "decimal.js";
import Papa from "papaparse";
import { booksScopeSchema, type TaxOption } from "./books";

export const financeDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Enter a valid calendar date");
const money = z.coerce.number().finite().nonnegative().max(1e12);
export const purchaseLineSchema = z.object({
  description: z.string().trim().min(1, "Describe what was bought").max(300),
  accountId: z.string().uuid({ message: "Choose an expense or asset account" }),
  quantity: z.coerce.number().finite().positive().max(1e9),
  unitPrice: money,
  discountRate: z.coerce.number().min(0).max(100).default(0),
  taxRateId: z.union([z.literal(""), z.string().uuid()]).default(""),
});
export const purchasePayloadSchema = z
  .object({
    supplierId: z.string().uuid({ message: "Select a supplier" }),
    idempotencyKey: z.string().uuid().optional(),
    issueDate: financeDate,
    dueDate: financeDate,
    reference: z.string().trim().max(120),
    notes: z.string().trim().max(2000),
    taxMode: z.enum(["exclusive", "inclusive"]),
    purchaseOrderId: z.union([z.literal(""), z.string().uuid()]).default(""),
    lines: z.array(purchaseLineSchema).min(1).max(100),
  })
  .refine((value) => value.dueDate >= value.issueDate, {
    message: "Due date cannot precede the purchase date",
    path: ["dueDate"],
  });
export const statementRowSchema = z.object({
  date: financeDate,
  description: z.string().max(300),
  reference: z.string().max(120),
  amount: z
    .number()
    .finite()
    .refine((v) => v !== 0, "A statement amount cannot be zero"),
});
export const statementImportSchema = z
  .object({
    accountId: z.string().uuid({ message: "Choose the money account" }),
    name: z.string().trim().min(1, "Name this statement").max(160),
    from: financeDate,
    to: financeDate,
    openingBalance: z.coerce.number().finite(),
    closingBalance: z.coerce.number().finite(),
    rows: z.array(statementRowSchema).min(1).max(1000),
  })
  .superRefine((v, ctx) => {
    if (v.from > v.to)
      ctx.addIssue({
        code: "custom",
        message: "Statement end must follow its start",
        path: ["to"],
      });
    if (v.rows.some((row) => row.date < v.from || row.date > v.to))
      ctx.addIssue({
        code: "custom",
        message: "All transactions must be inside the statement dates",
      });
    const closing = v.rows.reduce(
      (sum, row) => sum.plus(new Decimal(row.amount).toDecimalPlaces(2)),
      new Decimal(v.openingBalance).toDecimalPlaces(2),
    );
    if (!closing.equals(new Decimal(v.closingBalance).toDecimalPlaces(2)))
      ctx.addIssue({
        code: "custom",
        message: "Opening balance plus transactions must equal closing balance",
        path: ["closingBalance"],
      });
  });
export const supplierPaymentSchema = z.object({
  amount: money.positive("Enter an amount greater than zero"),
  paymentDate: financeDate,
  accountId: z.string().uuid({ message: "Choose the account to pay from" }),
  reference: z.string().trim().max(120),
  idempotencyKey: z.string().uuid(),
});
export const bankTransactionSchema = z
  .object({
    accountId: z.string().uuid({ message: "Choose the account the money leaves" }),
    counterAccountId: z.string().uuid({ message: "Choose the other account" }),
    amount: money.positive("Enter an amount greater than zero"),
    date: financeDate,
    kind: z.enum(["transfer", "charge"]),
    reference: z.string().trim().max(120),
    idempotencyKey: z.string().uuid(),
  })
  .refine((v) => v.accountId !== v.counterAccountId, {
    message: "Choose two different accounts",
    path: ["counterAccountId"],
  });
export const bankAccountSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/, "Use up to 20 letters, numbers, dots or hyphens"),
  name: z.string().trim().min(2).max(120),
});
const scope = booksScopeSchema.shape;
export const financeActionSchema = z.discriminatedUnion("action", [
  z.object({
    ...scope,
    action: z.literal("saveBill"),
    id: z.string().uuid().nullable(),
    payload: purchasePayloadSchema,
  }),
  z.object({ ...scope, action: z.literal("saveOrder"), payload: purchasePayloadSchema }),
  z.object({ ...scope, action: z.literal("postBill"), id: z.string().uuid() }),
  z.object({ ...scope, action: z.literal("approveOrder"), id: z.string().uuid() }),
  z.object({
    ...scope,
    action: z.literal("payBill"),
    id: z.string().uuid(),
    payload: supplierPaymentSchema,
  }),
  z.object({
    ...scope,
    action: z.literal("bankTransaction"),
    payload: bankTransactionSchema,
  }),
  z.object({
    ...scope,
    action: z.literal("bankAccount"),
    ...bankAccountSchema.shape,
  }),
  z.object({ ...scope, action: z.literal("importStatement"), payload: statementImportSchema }),
  z.object({
    ...scope,
    action: z.literal("match"),
    id: z.string().uuid(),
    journalLineId: z.string().uuid().nullable(),
  }),
  z.object({ ...scope, action: z.literal("reconcile"), id: z.string().uuid() }),
]);
export type FinanceAction = z.infer<typeof financeActionSchema>;
export type PurchasePayload = z.infer<typeof purchasePayloadSchema>;
export type PurchaseLine = z.infer<typeof purchaseLineSchema>;
export type StatementRow = z.infer<typeof statementRowSchema>;
export const billSchema = z.object({
  id: z.string(),
  supplier_id: z.string(),
  purchase_order_id: z.string().nullable(),
  bill_number: z.string(),
  supplier_reference: z.string(),
  issue_date: z.string(),
  due_date: z.string(),
  notes: z.string(),
  tax_mode: z.enum(["exclusive", "inclusive"]),
  currency: z.string(),
  subtotal: z.number(),
  tax_total: z.number(),
  total: z.number(),
  amount_paid: z.number(),
  status: z.enum(["draft", "posted"]),
  journal_entry_id: z.string().nullable(),
});
export const billLineSchema = z.object({
  description: z.string(),
  account_id: z.string(),
  quantity: z.number(),
  unit_price: z.number(),
  discount_rate: z.number(),
  tax_rate_id: z.string().nullable(),
  net_amount: z.number(),
  tax_amount: z.number(),
  line_total: z.number(),
});
export const paymentSchema = z.object({
  id: z.string(),
  bill_id: z.string(),
  supplier_id: z.string(),
  voucher_number: z.string(),
  payment_date: z.string(),
  amount: z.number(),
  account_id: z.string(),
  reference: z.string(),
});
export const billDetailSchema = z.object({
  bill: billSchema.nullable(),
  lines: z.array(billLineSchema),
  payments: z.array(paymentSchema),
});
export type BillDetail = z.infer<typeof billDetailSchema>;
export type Bill = z.infer<typeof billSchema>;
const accountReport = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  type: z.string(),
  amount: z.number(),
});
const ageingRow = z.object({
  id: z.string(),
  reference: z.string(),
  partyId: z.string(),
  partyName: z.string(),
  dueDate: z.string(),
  outstanding: z.number(),
  daysOverdue: z.number(),
});
export type AgeingRow = z.infer<typeof ageingRow>;
export const financialReportSchema = z.object({
  income: z.object({
    rows: z.array(accountReport),
    revenue: z.number(),
    otherIncome: z.number(),
    costOfSales: z.number(),
    operatingExpenses: z.number(),
    otherExpenses: z.number(),
    grossProfit: z.number(),
    netProfit: z.number(),
  }),
  balanceSheet: z.object({
    rows: z.array(accountReport),
    assets: z.number(),
    liabilities: z.number(),
    equity: z.number(),
    earnings: z.number(),
    totalEquity: z.number(),
    difference: z.number(),
  }),
  cashFlow: z.object({
    opening: z.number(),
    operating: z.number(),
    investing: z.number(),
    financing: z.number(),
    netChange: z.number(),
    closing: z.number(),
  }),
  receivableAgeing: z.array(ageingRow),
  payableAgeing: z.array(ageingRow),
});
export const partyStatementSchema = z.object({
  opening: z.number(),
  closing: z.number(),
  rows: z.array(
    z.object({
      id: z.string(),
      date: z.string(),
      reference: z.string(),
      memo: z.string(),
      debit: z.number(),
      credit: z.number(),
      balance: z.number(),
    }),
  ),
});
const bankLineSchema = z.object({
  id: z.string(),
  date: z.string(),
  reference: z.string(),
  memo: z.string(),
  accountId: z.string(),
  amount: z.number(),
  matched: z.boolean(),
});
export const financeWorkspaceSchema = z.object({
  bills: z.array(billSchema),
  billCount: z.number(),
  orders: z.array(
    z.object({
      id: z.string(),
      supplier_id: z.string(),
      order_number: z.string(),
      order_date: z.string(),
      status: z.enum(["draft", "approved", "billed"]),
      total: z.number(),
      payload: purchasePayloadSchema,
    }),
  ),
  payments: z.array(paymentSchema),
  accounts: z.array(
    z.object({ id: z.string(), code: z.string(), name: z.string(), balance: z.number() }),
  ),
  bankLines: z.array(bankLineSchema),
  matchCandidates: z.array(bankLineSchema),
  statements: z.array(
    z.object({
      id: z.string(),
      account_id: z.string(),
      name: z.string(),
      starts_on: z.string(),
      ends_on: z.string(),
      opening_balance: z.number(),
      closing_balance: z.number(),
      status: z.enum(["open", "reconciled"]),
    }),
  ),
  statementLines: z.array(
    z.object({
      id: z.string(),
      transaction_date: z.string(),
      description: z.string(),
      reference: z.string(),
      amount: z.number(),
      journal_line_id: z.string().nullable(),
    }),
  ),
  reconciliation: z
    .object({ bookBalance: z.number(), outstanding: z.number(), statementBalance: z.number() })
    .nullable(),
  reports: financialReportSchema,
});
export type FinanceWorkspace = z.infer<typeof financeWorkspaceSchema>;
export function purchaseTotals(
  lines: PurchaseLine[],
  taxes: TaxOption[],
  mode: "exclusive" | "inclusive",
) {
  const result = lines.reduce(
    (sum, line) => {
      const gross = new Decimal(line.quantity || 0).times(line.unitPrice || 0).toDecimalPlaces(2);
      const discounted = gross.minus(
        gross
          .times(line.discountRate || 0)
          .div(100)
          .toDecimalPlaces(2),
      );
      const rate = new Decimal(taxes.find((t) => t.id === line.taxRateId)?.rate ?? 0);
      const net =
        mode === "inclusive"
          ? discounted.div(rate.div(100).plus(1)).toDecimalPlaces(2)
          : discounted;
      const tax =
        mode === "inclusive" ? discounted.minus(net) : net.times(rate).div(100).toDecimalPlaces(2);
      return {
        net: sum.net.plus(net),
        tax: sum.tax.plus(tax),
        total: sum.total.plus(net).plus(tax),
      };
    },
    { net: new Decimal(0), tax: new Decimal(0), total: new Decimal(0) },
  );
  return { net: result.net.toNumber(), tax: result.tax.toNumber(), total: result.total.toNumber() };
}
export function ageingBuckets(rows: AgeingRow[]) {
  const buckets = [new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(0)];
  for (const row of rows) {
    const idx =
      row.daysOverdue <= 0
        ? 0
        : row.daysOverdue <= 30
          ? 1
          : row.daysOverdue <= 60
            ? 2
            : row.daysOverdue <= 90
              ? 3
              : 4;
    const current = buckets[idx];
    if (current) buckets[idx] = current.plus(row.outstanding);
  }
  return buckets.map((value) => value.toNumber());
}
export type ImportMapping = {
  date: string;
  amount: string;
  debit: string;
  credit: string;
  description: string;
  reference: string;
};
export function parseCsvGrid(text: string): unknown[][] {
  const parsed = Papa.parse<unknown[]>(text, { skipEmptyLines: "greedy" });
  if (parsed.errors.length)
    throw new Error("The CSV could not be read. Check its separators and quotation marks.");
  return parsed.data;
}
function importedDate(value: unknown) {
  if (value instanceof Date && Number.isFinite(value.getTime()))
    return value.toISOString().slice(0, 10);
  const text = String(value ?? "").trim();
  const european = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (european)
    return `${european[3]}-${european[2]?.padStart(2, "0")}-${european[1]?.padStart(2, "0")}`;
  return text;
}
function importedNumber(value: unknown) {
  if (value === null || value === undefined || String(value).trim() === "") return 0;
  const text = String(value).trim().replaceAll(",", "");
  const number = Number(
    text.startsWith("(") && text.endsWith(")") ? `-${text.slice(1, -1)}` : text,
  );
  if (!Number.isFinite(number)) throw new Error("Invalid transaction amount");
  return number;
}
export function mapStatementGrid(grid: unknown[][], mapping: ImportMapping): StatementRow[] {
  const headers = grid[0]?.map(String) ?? [];
  if (!mapping.date || (!mapping.amount && !mapping.debit && !mapping.credit))
    throw new Error("Select the date and either a signed amount or debit/credit columns");
  const get = (row: unknown[], column: string) =>
    column ? row[headers.indexOf(column)] : undefined;
  const rows = grid
    .slice(1)
    .filter((row) => row.some((v) => v !== null && v !== undefined && String(v).trim() !== ""));
  if (rows.length > 1000)
    throw new Error(
      "A statement can contain at most 1,000 rows; split larger statements before importing",
    );
  return rows.map((row, index) => {
    try {
      return statementRowSchema.parse({
        date: importedDate(get(row, mapping.date)),
        amount: mapping.amount
          ? importedNumber(get(row, mapping.amount))
          : new Decimal(importedNumber(get(row, mapping.credit)))
              .minus(importedNumber(get(row, mapping.debit)))
              .toNumber(),
        description: String(get(row, mapping.description) ?? ""),
        reference: String(get(row, mapping.reference) ?? ""),
      });
    } catch {
      throw new Error(`Check the date and amount on file row ${index + 2}`);
    }
  });
}
