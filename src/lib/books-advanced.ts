import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";

/** Phase 4 Books actions, each handled by one permission-checked database function. */
export const advancedActions = {
  postCredit: "books_post_credit",
  applyCredit: "books_apply_credit",
  refundCredit: "books_refund_credit",
  receivePayment: "books_receive_payment",
  payBills: "books_pay_bills",
  reverse: "books_reverse",
  saveJournal: "books_save_manual_journal",
  postJournal: "books_post_manual_journal",
  saveRules: "books_save_approval_rules",
  requestApproval: "books_request_approval",
  decideApproval: "books_decide_approval",
  saveQuotation: "books_save_quotation",
  convertQuotation: "books_convert_quotation",
  saveRecurring: "books_save_recurring",
  runRecurring: "books_run_recurring",
  logReminder: "books_log_reminder",
  recordExpense: "books_record_expense",
  saveAttachment: "books_save_attachment",
  setPeriod: "books_set_period",
  suggestMatches: "books_suggest_matches",
  createFromLine: "books_create_from_statement_line",
  recordWithholding: "books_record_withholding",
  saveBudget: "books_save_budget",
  tagJournal: "books_tag_journal",
  skipOpening: "books_skip_opening",
} as const;
export type AdvancedAction = keyof typeof advancedActions;
export const advancedViews = ["credits", "open_documents", "payments", "journals", "quotations", "recurring", "expenses", "approvals", "periods", "tax", "budgets", "reminders", "attachments", "tags", "journal"] as const;
export type AdvancedView = (typeof advancedViews)[number];
export type Row = { [key: string]: Json | undefined };
export const text = (row: Row | undefined, key: string) => {
  const value = row?.[key];
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
};
export const num = (row: Row | undefined, key: string) => {
  const value = row?.[key];
  return typeof value === "number" ? value : typeof value === "string" && value !== "" && Number.isFinite(Number(value)) ? Number(value) : 0;
};
export const rowsOf = (data: Row | undefined, key = "rows"): Row[] => {
  const value = data?.[key];
  return Array.isArray(value) ? (value.filter((item) => item !== null && typeof item === "object" && !Array.isArray(item)) as Row[]) : [];
};

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
const pick = (message: string) => z.string().uuid({ message });
const positive = z.coerce.number({ invalid_type_error: "Enter an amount" }).finite("Enter an amount").positive("Enter an amount greater than zero").max(1e12, "This amount is too large");
const reason = z.string().trim().min(5, "Give a reason of at least 5 characters").max(300, "Keep the reason under 300 characters");

export const creditSchema = z.object({
  kind: z.enum(["customer_credit", "supplier_credit", "customer_advance", "supplier_advance"]),
  partyId: pick("Choose who this is for"),
  date,
  accountId: pick("Choose an account"),
  amount: positive,
  taxRateId: z.union([z.literal(""), z.string().uuid()]).default(""),
  reason: z.string().trim().max(300, "Keep the reason under 300 characters").default(""),
  documentId: z.union([z.literal(""), z.string().uuid()]).default(""),
  idempotencyKey: z.string().uuid(),
});
export const applyCreditSchema = z.object({ creditId: z.string().uuid(), documentId: pick("Choose the invoice or bill"), amount: positive, date });
export const refundSchema = z.object({ creditId: z.string().uuid(), amount: positive, date, accountId: pick("Choose the bank, cash or mobile money account"), idempotencyKey: z.string().uuid() });
export const reverseAnySchema = z.object({ type: z.enum(["supplier_bill", "receipt", "supplier_payment", "expense", "manual_journal", "credit"]), id: z.string().uuid(), reason });
export const allocationSchema = z.object({
  partyId: pick("Choose who this payment is for"),
  date,
  accountId: pick("Choose the bank, cash or mobile money account"),
  reference: z.string().trim().max(120, "Keep the reference under 120 characters").default(""),
  idempotencyKey: z.string().uuid(),
  allocations: z.array(z.object({ documentId: z.string().uuid(), amount: positive })).min(1, "Enter an amount against at least one document"),
});
export const journalLineSchema = z.object({ accountId: pick("Choose an account"), debit: z.coerce.number().min(0, "Enter zero or more").default(0), credit: z.coerce.number().min(0, "Enter zero or more").default(0), description: z.string().trim().max(200).default("") });
export const journalSchema = z
  .object({ id: z.string().uuid().optional(), date, memo: z.string().trim().min(3, "Describe what this journal is for").max(200, "Keep the description under 200 characters"), lines: z.array(journalLineSchema).min(2, "Add at least two lines").max(100) })
  .superRefine((value, context) => {
    value.lines.forEach((line, index) => {
      if ((line.debit > 0) === (line.credit > 0)) context.addIssue({ code: "custom", path: ["lines", index, "debit"], message: "Enter either a debit or a credit on each line" });
    });
    const totals = journalTotals(value.lines);
    if (totals.debit !== totals.credit) context.addIssue({ code: "custom", path: ["lines"], message: `Debits and credits must be equal. They differ by ${Math.abs(totals.difference).toLocaleString()}.` });
  });
export const expenseSchema = z.object({
  date,
  accountId: pick("Choose what this expense was for"),
  moneyAccountId: pick("Choose the account it was paid from"),
  amount: positive,
  description: z.string().trim().min(2, "Describe the expense").max(300, "Keep the description under 300 characters"),
  supplierId: z.union([z.literal(""), z.string().uuid()]).default(""),
  branchId: z.string().default(""),
  departmentId: z.string().default(""),
  project: z.string().trim().max(80, "Keep the project name under 80 characters").default(""),
  idempotencyKey: z.string().uuid(),
});
const limit = z.union([z.literal(""), z.coerce.number().min(0, "Enter zero or more").max(1e12)]).transform((value) => (value === "" ? "" : String(value)));
export const rulesSchema = z.object({ billLimit: limit, paymentLimit: limit, journalLimit: limit, preventSelfApproval: z.boolean() });
export const periodSchema = z.object({ periodId: z.string().uuid(), status: z.enum(["open", "closed"]), reason });
export const withholdingSchema = z.object({
  direction: z.enum(["customer", "supplier"]),
  documentId: pick("Choose the invoice or bill"),
  date,
  rate: z.coerce.number().positive("Enter the rate, for example 6").max(100, "The rate cannot be more than 100"),
  amount: positive,
  certificate: z.string().trim().max(80, "Keep the certificate number under 80 characters").default(""),
  idempotencyKey: z.string().uuid(),
});
export const recurringSchema = z.object({
  kind: z.enum(["invoice", "bill"]),
  sourceId: pick("Choose the document to repeat"),
  name: z.string().trim().min(2, "Give this schedule a name").max(120, "Keep the name under 120 characters"),
  frequency: z.enum(["weekly", "monthly", "quarterly", "yearly"]),
  nextDate: date,
  endDate: z.union([z.literal(""), date]).default(""),
});
export const quotationLineSchema = z.object({
  description: z.string().trim().min(1, "Describe the product or service").max(300),
  revenueAccountId: pick("Choose an income account"),
  quantity: z.coerce.number().positive("Enter a quantity greater than zero"),
  unitPrice: z.coerce.number().min(0, "Enter a price of zero or more"),
  discountRate: z.coerce.number().min(0).max(100).default(0),
  taxRateId: z.union([z.literal(""), z.string().uuid()]).default(""),
});
export const quotationSchema = z
  .object({ customerId: pick("Select a customer"), issueDate: date, dueDate: date, customerReference: z.string().trim().max(120).default(""), notes: z.string().trim().max(2000).default(""), taxMode: z.enum(["exclusive", "inclusive"]).default("exclusive"), lines: z.array(quotationLineSchema).min(1, "Add at least one line").max(100) })
  .refine((value) => value.dueDate >= value.issueDate, { message: "The valid-until date cannot be before the quotation date", path: ["dueDate"] });

const cents = (value: number) => Math.round((value + Number.EPSILON) * 100);
/** Debit and credit totals of journal lines, compared in whole cents. */
export function journalTotals(lines: { debit: number; credit: number }[]) {
  const debit = lines.reduce((sum, line) => sum + cents(Number(line.debit) || 0), 0);
  const credit = lines.reduce((sum, line) => sum + cents(Number(line.credit) || 0), 0);
  return { debit: debit / 100, credit: credit / 100, difference: (debit - credit) / 100 };
}
/** Spreads one payment across documents oldest first, never more than each one's unpaid amount. */
export function spreadPayment(total: number, documents: { id: string; outstanding: number }[]) {
  let left = cents(total);
  const result: Record<string, number> = {};
  for (const document of documents) {
    const use = Math.max(0, Math.min(left, cents(document.outstanding)));
    if (use > 0) result[document.id] = use / 100;
    left -= use;
  }
  return { allocations: result, unallocated: left / 100 };
}
/** Whether an amount needs approval: a blank limit means no approval is needed. */
export const needsApproval = (amount: number, limitValue: number | null | undefined) => limitValue !== null && limitValue !== undefined && amount >= limitValue;
/** Budget against actual: for income, more than budget is favourable; for costs, less is. */
export function budgetVariance(accountType: string, budget: number, actual: number) {
  const income = accountType === "revenue" || accountType === "other_income";
  const difference = (cents(actual) - cents(budget)) / 100;
  return { difference, favourable: income ? difference >= 0 : difference <= 0, used: budget > 0 ? Math.round((actual / budget) * 100) : null };
}
/** The dates of the period just before the given one, of the same length. */
export function previousPeriod(from: string, to: string) {
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const previousEnd = new Date(start.getTime() - 86_400_000);
  const previousStart = new Date(previousEnd.getTime() - (days - 1) * 86_400_000);
  return { from: previousStart.toISOString().slice(0, 10), to: previousEnd.toISOString().slice(0, 10) };
}
export const reminderMessage = (business: string, invoice: string, amount: string, due: string, days: number) =>
  `Hello, this is a reminder from ${business || "us"} that invoice ${invoice} for ${amount} was due on ${due} (${days} ${days === 1 ? "day" : "days"} ago). Please let us know when we can expect payment. Thank you.`;
export const creditKindLabels: Record<string, string> = { customer_credit: "Credit note", supplier_credit: "Supplier credit", customer_advance: "Advance received", supplier_advance: "Advance paid" };
export const sourceLabels: Record<string, string> = {
  invoice: "Invoice", receipt: "Payment received", invoice_reversal: "Cancelled invoice", supplier_bill: "Supplier bill", supplier_payment: "Payment made", bank_transfer: "Transfer", bank_charge: "Bank charge", opening_balance: "Opening balances",
  credit_note: "Credit note", supplier_credit: "Supplier credit", customer_advance: "Advance received", supplier_advance: "Advance paid", advance_application: "Advance used", refund: "Refund", withholding: "Withholding tax", manual_journal: "Manual journal", expense: "Expense", bank_entry: "Bank statement entry", reversal: "Reversal",
};
