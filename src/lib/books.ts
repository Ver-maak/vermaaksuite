import { z } from "zod";

export const accountTypes = [
  "asset",
  "liability",
  "equity",
  "revenue",
  "cost_of_sales",
  "operating_expense",
  "other_income",
  "other_expense",
] as const;
export const accountTypeLabels: Record<(typeof accountTypes)[number], string> = {
  asset: "Asset",
  liability: "Liability",
  equity: "Equity",
  revenue: "Revenue",
  cost_of_sales: "Cost of sales",
  operating_expense: "Operating expense",
  other_income: "Other income",
  other_expense: "Other expense",
};
const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Use a valid calendar date");
const amount = (maximum: number) => z.coerce.number().finite().nonnegative().max(maximum);
export const booksScopeSchema = z.object({
  organisationId: z.string().uuid(),
  legalEntityId: z.string().uuid(),
});
export const booksSetupSchema = booksScopeSchema.extend({
  startMonth: z.coerce.number().int().min(1).max(12).default(1),
});
export const customerSchema = z.object({
  organisationId: z.string().uuid(),
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(160),
  kind: z.enum(["customer", "supplier", "both"]).default("customer"),
  email: z.union([z.literal(""), z.string().trim().toLowerCase().email().max(254)]),
  telephone: z.string().trim().max(40),
  taxId: z.string().trim().max(80),
  billingAddress: z.string().trim().max(500),
});
export const invoiceLineSchema = z.object({
  description: z.string().trim().min(1, "Describe the product or service").max(300),
  revenueAccountId: z.string().uuid({ message: "Choose a revenue account" }),
  quantity: z.coerce.number().finite().positive().max(1_000_000_000),
  unitPrice: amount(1_000_000_000_000),
  discountRate: amount(100).default(0),
  taxRateId: z.union([z.literal(""), z.string().uuid()]).default(""),
});
export const invoiceSchema = booksScopeSchema
  .extend({
    id: z.string().uuid().optional(),
    idempotencyKey: z.string().uuid().optional(),
    customerId: z.string().uuid({ message: "Select a customer" }),
    issueDate: dateString,
    dueDate: dateString,
    customerReference: z.string().trim().max(120),
    notes: z.string().trim().max(2000),
    taxMode: z.enum(["exclusive", "inclusive"]),
    lines: z.array(invoiceLineSchema).min(1).max(100),
  })
  .refine((value) => value.dueDate >= value.issueDate, {
    message: "The due date cannot be before the issue date",
    path: ["dueDate"],
  });
export const receiptSchema = booksScopeSchema.extend({
  invoiceId: z.string().uuid(),
  amount: z.coerce.number().finite().positive("Enter an amount greater than zero"),
  paymentDate: dateString,
  depositAccountId: z.string().uuid({ message: "Choose the account the money went into" }),
  reference: z.string().trim().max(120),
  idempotencyKey: z.string().uuid(),
});
export const booksSettingsSchema = booksScopeSchema
  .extend({
    invoicePrefix: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{1,10}$/, "Use 1–10 letters, numbers, hyphens or underscores"),
    paymentTermsDays: z.coerce.number().int().min(0).max(365),
    taxRegistered: z.boolean(),
    taxRegistrationNumber: z.string().trim().max(80),
  })
  .refine((value) => !value.taxRegistered || value.taxRegistrationNumber.length > 0, {
    message: "Enter the tax registration number before enabling VAT",
    path: ["taxRegistrationNumber"],
  });
export const accountSchema = booksScopeSchema.extend({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9._-]{0,19}$/, "Use up to 20 letters, numbers, dots or hyphens"),
  name: z.string().trim().min(2).max(120),
  accountType: z.enum(accountTypes),
  parentId: z.union([z.literal(""), z.string().uuid()]).default(""),
});
export const taxRateSchema = booksScopeSchema
  .extend({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z][A-Z0-9_]{1,19}$/, "Start with a letter; use 2–20 letters, numbers or underscores"),
    name: z.string().trim().min(2).max(120),
    rate: amount(100),
    effectiveFrom: dateString,
    effectiveTo: z.union([z.literal(""), dateString]).default(""),
  })
  .refine((value) => !value.effectiveTo || value.effectiveTo >= value.effectiveFrom, {
    message: "The end date cannot be before the effective date",
    path: ["effectiveTo"],
  });
export const reverseSchema = booksScopeSchema.extend({
  invoiceId: z.string().uuid(),
  reason: z.string().trim().min(5, "Give a reason of at least 5 characters").max(500),
});

export type InvoiceInput = z.infer<typeof invoiceSchema>;
export type InvoiceLineInput = z.infer<typeof invoiceLineSchema>;
export type TaxOption = {
  id: string;
  rate: number;
  code: string;
  name: string;
  effective_from: string;
  effective_to: string | null;
  active: boolean;
};
const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function calculateInvoiceTotals(
  lines: InvoiceLineInput[],
  taxes: TaxOption[],
  taxMode: "exclusive" | "inclusive",
) {
  return lines.reduce(
    (totals, line) => {
      const gross = round2(line.quantity * line.unitPrice);
      const discount = round2((gross * line.discountRate) / 100);
      const rate = taxes.find((tax) => tax.id === line.taxRateId)?.rate ?? 0;
      const net =
        taxMode === "inclusive" ? round2((gross - discount) / (1 + rate / 100)) : gross - discount;
      const tax =
        taxMode === "inclusive" ? round2(gross - discount - net) : round2((net * rate) / 100);
      return {
        subtotal: round2(totals.subtotal + net),
        discount: round2(totals.discount + discount),
        tax: round2(totals.tax + tax),
        total: round2(totals.total + net + tax),
      };
    },
    { subtotal: 0, discount: 0, tax: 0, total: 0 },
  );
}
export function formatMoney(value: number, currency = "UGX") {
  return `${currency} ${new Intl.NumberFormat("en-UG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`;
}
/** Today's date (YYYY-MM-DD) in the given time zone; defaults to the product's home zone. */
export function dateToday(timeZone = "Africa/Kampala", now: Date = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}
export const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;
/** First and last day of the financial year containing `today`, for a year starting in `startMonth`. */
export function financialYearRange(today: string, startMonth: number) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const startYear = month >= startMonth ? year : year - 1;
  const from = `${startYear}-${String(startMonth).padStart(2, "0")}-01`;
  const end = new Date(Date.UTC(startYear + 1, startMonth - 1, 0));
  return { from, to: end.toISOString().slice(0, 10) };
}
export function addDays(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
