import { z } from "zod";
import Papa from "papaparse";
import { booksScopeSchema } from "./books";
import type { BooksSearch } from "./books-nav";

/** Books navigation: seven sections, each with its own tabs, all kept in the URL. */
export const booksSections = [
  { key: "overview", label: "Overview", tabs: [] },
  { key: "sales", label: "Sales", tabs: [["invoices", "Invoices"], ["quotes", "Quotations"], ["customers", "Customers"], ["items", "Products & services"], ["credits", "Credits & payments"], ["reminders", "Reminders"]] },
  { key: "purchases", label: "Purchases", tabs: [["bills", "Bills"], ["orders", "Purchase orders"], ["expenses", "Expenses"], ["suppliers", "Suppliers"], ["vouchers", "Payments made"], ["credits", "Credits & payments"]] },
  { key: "banking", label: "Banking", tabs: [] },
  { key: "accounting", label: "Accounting", tabs: [["accounts", "Chart of accounts"], ["ledger", "Ledger"], ["journals", "Manual journals"], ["approvals", "Approvals"], ["periods", "Close months"], ["tax", "VAT & withholding"], ["budgets", "Budgets"], ["tags", "Branches & projects"], ["recurring", "Repeating"], ["opening", "Opening balances"]] },
  { key: "reports", label: "Reports", tabs: [] },
  { key: "settings", label: "Settings", tabs: [["business", "Business details"], ["documents", "Invoices & tax"], ["years", "Financial years"]] },
] as const;
export type BooksSection = (typeof booksSections)[number]["key"];
/** The section and tab a Books address points at; unknown values fall back to the first valid one. */
export function resolveBooksNav(search: BooksSearch): { section: BooksSection; tab: string } {
  const section = booksSections.find((item) => item.key === search.section) ?? booksSections[0];
  const tabs = section.tabs as readonly (readonly [string, string])[];
  const tab = tabs.find(([key]) => key === search.tab)?.[0] ?? tabs[0]?.[0] ?? "";
  return { section: section.key, tab };
}

const optionalEmail = z.union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email address").max(254)]);
export const businessSchema = booksScopeSchema.extend({
  businessName: z.string().trim().max(160, "Keep the name under 160 characters").optional(),
  businessAddress: z.string().trim().max(500, "Keep the address under 500 characters").optional(),
  businessPhone: z.string().trim().max(40, "Keep the phone number under 40 characters").optional(),
  businessEmail: optionalEmail.optional(),
  businessTin: z.string().trim().max(80, "Keep the TIN under 80 characters").optional(),
  paymentInstructions: z.string().trim().max(1000, "Keep payment instructions under 1,000 characters").optional(),
  logoData: z.union([z.literal(""), z.string().regex(/^data:image\/(png|jpeg);base64,/, "Use a PNG or JPEG image").max(300_000, "This logo is too large. Use a smaller image.")]).optional(),
  setupDismissed: z.boolean().optional(),
});
export const itemSchema = booksScopeSchema.extend({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Enter a name of at least 2 characters").max(160, "Keep the name under 160 characters"),
  description: z.string().trim().max(300, "Keep the description under 300 characters"),
  kind: z.enum(["product", "service"]),
  unitPrice: z.coerce.number({ message: "Enter a price" }).finite().nonnegative("The price cannot be negative").max(1_000_000_000_000),
  incomeAccountId: z.union([z.literal(""), z.string().uuid()]),
  taxRateId: z.union([z.literal(""), z.string().uuid()]),
  archived: z.boolean().default(false),
});
export const shareSchema = booksScopeSchema.extend({ invoiceId: z.string().uuid(), days: z.coerce.number().int().min(1, "Choose at least 1 day").max(90, "Choose 90 days or fewer") });

export const invoiceDocumentSchema = z.object({
  business: z.object({ name: z.string(), address: z.string(), phone: z.string(), email: z.string(), tin: z.string(), vatNumber: z.string(), paymentInstructions: z.string(), logo: z.string() }),
  customer: z.object({ name: z.string(), address: z.string(), email: z.string(), telephone: z.string(), tin: z.string() }),
  invoice: z.object({ id: z.string(), number: z.string(), status: z.string(), paymentStatus: z.string(), issueDate: z.string(), dueDate: z.string(), reference: z.string(), notes: z.string(), taxMode: z.string(), currency: z.string(), subtotal: z.number(), discount: z.number(), tax: z.number(), total: z.number(), paid: z.number() }),
  lines: z.array(z.object({ description: z.string(), quantity: z.number(), unitPrice: z.number(), discountRate: z.number(), net: z.number(), tax: z.number(), total: z.number(), taxLabel: z.string() })),
  expiresAt: z.string().optional(),
});
export type InvoiceDocument = z.infer<typeof invoiceDocumentSchema>;
const invoiceRow = z.object({ id: z.string(), organisation_id: z.string(), legal_entity_id: z.string(), customer_id: z.string(), invoice_number: z.string().nullable(), status: z.string(), payment_status: z.string(), issue_date: z.string(), due_date: z.string(), customer_reference: z.string(), notes: z.string(), tax_mode: z.string(), currency: z.string(), subtotal: z.number(), discount_total: z.number(), tax_total: z.number(), total: z.number(), amount_paid: z.number(), journal_entry_id: z.string().nullable() });
const lineRow = z.object({ id: z.string(), description: z.string(), revenue_account_id: z.string(), quantity: z.number(), unit_price: z.number(), discount_rate: z.number(), tax_rate_id: z.string().nullable(), net_amount: z.number(), tax_amount: z.number(), line_total: z.number(), position: z.number() });
export const invoiceDetailSchema = z.object({
  invoice: invoiceRow,
  lines: z.array(lineRow),
  document: invoiceDocumentSchema,
  payments: z.array(z.object({ id: z.string(), receiptNumber: z.number(), date: z.string(), amount: z.number(), reference: z.string(), account: z.string() })),
  links: z.array(z.object({ id: z.string(), createdAt: z.string(), expiresAt: z.string(), revokedAt: z.string().nullable(), views: z.number(), lastViewedAt: z.string().nullable() })),
  events: z.array(z.object({ kind: z.string(), at: z.string(), who: z.string() })),
});
export type InvoiceDetail = z.infer<typeof invoiceDetailSchema>;
export const invoiceStates = ["all", "outstanding", "draft", "unpaid", "partly_paid", "overdue", "paid", "void"] as const;
export const invoiceStateLabels: Record<string, string> = { all: "All invoices", outstanding: "Awaiting payment", draft: "Draft", unpaid: "Sent, not paid", partly_paid: "Partly paid", overdue: "Overdue", paid: "Paid", void: "Cancelled" };
export const invoiceListSchema = z.object({
  total: z.number(), outstanding: z.number(),
  rows: z.array(z.object({ id: z.string(), invoice_number: z.string().nullable(), status: z.string(), payment_status: z.string(), issue_date: z.string(), due_date: z.string(), total: z.number(), amount_paid: z.number(), currency: z.string(), customer_id: z.string(), customer_name: z.string(), state: z.string() })),
});
export type InvoiceListRow = z.infer<typeof invoiceListSchema>["rows"][number];
export const listQuerySchema = booksScopeSchema.extend({
  search: z.string().max(80).default(""),
  sort: z.string().max(20).default(""),
  desc: z.boolean().default(true),
  page: z.coerce.number().int().min(0).max(100_000).default(0),
  pageSize: z.coerce.number().int().min(1).max(1000).default(25),
});
export const invoiceListQuerySchema = listQuerySchema.extend({ status: z.enum(invoiceStates).default("all"), customerId: z.string().uuid().optional() });
export const partyListQuerySchema = listQuerySchema.extend({ kind: z.enum(["customer", "supplier"]), archived: z.boolean().default(false) });
export const partyRowSchema = z.object({ id: z.string(), name: z.string(), kind: z.string(), email: z.string(), telephone: z.string(), tax_id: z.string(), billing_address: z.string(), archived_at: z.string().nullable(), balance: z.number(), documents: z.number() });
export type PartyRow = z.infer<typeof partyRowSchema>;
export const partyListSchema = z.object({ total: z.number(), rows: z.array(partyRowSchema) });
const profileDocument = z.object({ id: z.string(), number: z.string(), date: z.string(), due_date: z.string(), status: z.string(), payment_status: z.string().optional(), total: z.number(), amount_paid: z.number() });
export const partyProfileSchema = z.object({
  party: z.object({ id: z.string(), name: z.string(), kind: z.string(), email: z.string(), telephone: z.string(), tax_id: z.string(), billing_address: z.string(), archived_at: z.string().nullable() }),
  receivable: z.number(), payable: z.number(), invoiceCount: z.number(), billCount: z.number(),
  invoices: z.array(profileDocument), bills: z.array(profileDocument),
});
export const itemRowSchema = z.object({ id: z.string(), name: z.string(), description: z.string(), kind: z.string(), unit_price: z.number(), income_account_id: z.string().nullable(), tax_rate_id: z.string().nullable(), archived_at: z.string().nullable() });
export type ItemRow = z.infer<typeof itemRowSchema>;

/** A WhatsApp link with a prefilled message. Local Ugandan numbers (07…) become +256. */
export function whatsappLink(phone: string, message: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0") && digits.length === 10) digits = `256${digits.slice(1)}`;
  const target = digits.length >= 9 && digits.length <= 15 ? digits : "";
  return `https://wa.me/${target}?text=${encodeURIComponent(message)}`;
}
export function shareMessage(document: InvoiceDocument, url: string, money: (value: number, currency: string) => string) {
  const { invoice, business, customer } = document;
  const balance = Math.max(0, invoice.total - invoice.paid);
  return `Hello ${customer.name}, here is invoice ${invoice.number} from ${business.name} for ${money(invoice.total, invoice.currency)}${balance > 0 && balance < invoice.total ? ` (balance ${money(balance, invoice.currency)})` : ""}, due ${invoice.dueDate}. View it here: ${url}`;
}
export function linkState(link: { expiresAt: string; revokedAt: string | null }, now: Date = new Date()) {
  return link.revokedAt ? "revoked" : new Date(link.expiresAt).getTime() <= now.getTime() ? "expired" : "active";
}

export function toCsv(rows: Record<string, string | number>[]) {
  return `\uFEFF${Papa.unparse(rows)}`;
}

/** Bulk import: what each file must contain. */
export type ImportKind = "customers" | "suppliers" | "items" | "opening";
type Column = { key: string; label: string; required?: boolean; aliases: string[] };
export const importSpecs: Record<ImportKind, { title: string; columns: Column[]; sample: string[][] }> = {
  customers: {
    title: "customers",
    columns: [
      { key: "name", label: "Name", required: true, aliases: ["customer", "customer name", "company", "client"] },
      { key: "email", label: "Email", aliases: ["e-mail", "email address"] },
      { key: "telephone", label: "Telephone", aliases: ["phone", "mobile", "tel", "phone number"] },
      { key: "taxId", label: "TIN", aliases: ["tax id", "tax number", "tin number"] },
      { key: "billingAddress", label: "Address", aliases: ["billing address", "location"] },
    ],
    sample: [["Kampala Traders Ltd", "accounts@kampalatraders.example", "0772000000", "1000000000", "Plot 1 Kampala Road"]],
  },
  suppliers: {
    title: "suppliers",
    columns: [
      { key: "name", label: "Name", required: true, aliases: ["supplier", "supplier name", "vendor", "company"] },
      { key: "email", label: "Email", aliases: ["e-mail", "email address"] },
      { key: "telephone", label: "Telephone", aliases: ["phone", "mobile", "tel", "phone number"] },
      { key: "taxId", label: "TIN", aliases: ["tax id", "tax number", "tin number"] },
      { key: "billingAddress", label: "Address", aliases: ["billing address", "location"] },
    ],
    sample: [["Jinja Supplies", "sales@jinjasupplies.example", "0752000000", "1000000001", "Main Street, Jinja"]],
  },
  items: {
    title: "products and services",
    columns: [
      { key: "name", label: "Name", required: true, aliases: ["item", "product", "service", "item name"] },
      { key: "description", label: "Description", aliases: ["details"] },
      { key: "kind", label: "Type (product or service)", aliases: ["type", "kind"] },
      { key: "unitPrice", label: "Price", aliases: ["unit price", "rate", "amount", "selling price"] },
      { key: "accountCode", label: "Income account code", aliases: ["account", "account code", "income account"] },
      { key: "taxCode", label: "Tax code", aliases: ["tax", "vat", "vat code"] },
    ],
    sample: [["Consulting hour", "One hour of advisory work", "service", "150000", "4000", ""]],
  },
  opening: {
    title: "opening balances",
    columns: [
      { key: "accountCode", label: "Account code", required: true, aliases: ["code", "account", "account number"] },
      { key: "debit", label: "Debit", aliases: ["dr", "debits"] },
      { key: "credit", label: "Credit", aliases: ["cr", "credits"] },
    ],
    sample: [["1100", "5000000", ""], ["3000", "", "5000000"]],
  },
};
export const importTemplate = (kind: ImportKind) => {
  const spec = importSpecs[kind];
  return `\uFEFF${Papa.unparse([spec.columns.map((column) => column.label), ...spec.sample])}`;
};
const tidy = (value: unknown) => String(value ?? "").trim();
/** Matches each expected column to a file heading by name, so most files need no manual mapping. */
export function guessMapping(headers: unknown[], kind: ImportKind): Record<string, number> {
  const names = headers.map((header) => tidy(header).toLowerCase());
  const mapping: Record<string, number> = {};
  for (const column of importSpecs[kind].columns) {
    const wanted = [column.label.toLowerCase(), column.key.toLowerCase(), ...column.aliases];
    mapping[column.key] = names.findIndex((name) => wanted.includes(name));
  }
  return mapping;
}
export type ImportContext = { accounts: { id: string; code: string; active: boolean; account_type: string; system_key: string | null }[]; taxes: { code: string }[] };
export type ImportRow = { line: number; values: Record<string, string>; errors: string[]; accountId?: string };
const amountOf = (text: string) => (text === "" ? 0 : Number(text.replace(/[,\s]/g, "")));
/** Reads data rows (after the heading row) into named values and lists every problem per row. */
export function readImportRows(grid: unknown[][], mapping: Record<string, number>, kind: ImportKind, context: ImportContext): ImportRow[] {
  const spec = importSpecs[kind];
  const seen = new Set<string>();
  return grid.slice(1).flatMap((cells, index) => {
    if (!cells.some((cell) => tidy(cell))) return [];
    const values: Record<string, string> = {};
    for (const column of spec.columns) {
      const at = mapping[column.key] ?? -1;
      values[column.key] = at >= 0 ? tidy(cells[at]) : "";
    }
    const errors: string[] = [];
    const row: ImportRow = { line: index + 2, values, errors };
    for (const column of spec.columns) if (column.required && !values[column.key]) errors.push(`${column.label} is missing`);
    if (kind === "customers" || kind === "suppliers" || kind === "items") {
      const name = values["name"] ?? "";
      if (name && name.length < 2) errors.push("Name needs at least 2 characters");
      if (name.length > 160) errors.push("Name is longer than 160 characters");
      const key = name.toLowerCase();
      if (key && seen.has(key)) errors.push("This name appears earlier in the file");
      seen.add(key);
    }
    if (kind === "customers" || kind === "suppliers") {
      const email = values["email"] ?? "";
      if (email && !z.string().email().safeParse(email).success) errors.push("Email is not valid");
    }
    if (kind === "items") {
      const price = amountOf(values["unitPrice"] ?? "");
      if (!Number.isFinite(price) || price < 0) errors.push("Price must be a number of zero or more");
      const type = (values["kind"] ?? "").toLowerCase();
      if (type && type !== "product" && type !== "service") errors.push("Type must be product or service");
      const code = (values["accountCode"] ?? "").toUpperCase();
      if (code && !context.accounts.some((account) => account.code === code && ["revenue", "other_income"].includes(account.account_type))) errors.push(`${code} is not an income account`);
      const tax = (values["taxCode"] ?? "").toUpperCase();
      if (tax && !context.taxes.some((item) => item.code === tax)) errors.push(`${tax} is not a tax code`);
    }
    if (kind === "opening") {
      const code = (values["accountCode"] ?? "").toUpperCase();
      const account = context.accounts.find((item) => item.code === code);
      const debit = amountOf(values["debit"] ?? "");
      const credit = amountOf(values["credit"] ?? "");
      if (code && !account) errors.push(`Account ${code} is not in your chart of accounts`);
      else if (account && !account.active) errors.push(`Account ${code} is archived`);
      else if (account && ["accounts_receivable", "accounts_payable", "input_vat", "output_vat"].includes(account.system_key ?? "")) errors.push("Enter unpaid invoices and bills individually instead of an opening balance on this account");
      else if (account) row.accountId = account.id;
      if (code && seen.has(code)) errors.push("This account appears earlier in the file");
      seen.add(code);
      if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0) errors.push("Debit and credit must be numbers of zero or more");
      else if (debit > 0 === credit > 0) errors.push("Enter either a debit or a credit, not both and not neither");
    }
    return [row];
  });
}
/** Opening balances may only be posted when total debits equal total credits. */
export function openingTotals(rows: ImportRow[]) {
  const cents = (text: string | undefined) => Math.round((Number.isFinite(amountOf(text ?? "")) ? amountOf(text ?? "") : 0) * 100);
  const debit = rows.reduce((sum, row) => sum + cents(row.values["debit"]), 0);
  const credit = rows.reduce((sum, row) => sum + cents(row.values["credit"]), 0);
  return { debit: debit / 100, credit: credit / 100, balanced: debit > 0 && debit === credit };
}
export const importAmount = amountOf;
export const openingSchema = booksScopeSchema.extend({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the opening date"),
  idempotencyKey: z.string().uuid(),
  lines: z.array(z.object({ accountId: z.string().uuid(), debit: z.number().nonnegative(), credit: z.number().nonnegative() })).min(2, "Add at least two lines").max(500),
});
export const partyImportSchema = z.object({ organisationId: z.string().uuid(), kind: z.enum(["customer", "supplier"]), rows: z.array(z.object({ name: z.string().min(2).max(160), email: z.string().max(254), telephone: z.string().max(40), taxId: z.string().max(80), billingAddress: z.string().max(500) })).min(1).max(2000) });
export const itemImportSchema = booksScopeSchema.extend({ rows: z.array(z.object({ name: z.string().min(2).max(160), description: z.string().max(300), kind: z.string().max(20), unitPrice: z.number().nonnegative(), accountCode: z.string().max(20), taxCode: z.string().max(20) })).min(1).max(2000) });

/** Guided setup: each step is done from real records, never from a tick box. */
export function setupSteps(input: { businessName: string; hasLogo: boolean; yearCount: number; vatOn: boolean; moneyAccounts: number; openingPosted: boolean; openingSkipped?: boolean; customers: number; invoices: number }) {
  return [
    { key: "business", title: "Business details and logo", detail: "Shown on your invoices and receipts", done: Boolean(input.businessName) },
    { key: "year", title: "Financial year", detail: "Your accounting year and monthly periods", done: input.yearCount > 0 },
    { key: "vat", title: "VAT", detail: input.vatOn ? "VAT is switched on" : "VAT is off. Switch it on only if the business is VAT registered", done: true },
    { key: "money", title: "Bank and mobile money accounts", detail: "Where money comes in and goes out", done: input.moneyAccounts > 0 },
    { key: "opening", title: "Opening balances", detail: input.openingSkipped ? "You chose to start with no opening balances" : "What you had when you started using Books", done: input.openingPosted || Boolean(input.openingSkipped) },
    { key: "customer", title: "First customer", detail: "Someone you will invoice", done: input.customers > 0 },
    { key: "invoice", title: "First invoice", detail: "Create and finalise an invoice", done: input.invoices > 0 },
  ] as const;
}
/** Short, plain explanations of accounting words used on Books screens. */
export const glossary: Record<string, string> = {
  "Chart of accounts": "The list of categories your money is sorted into, such as bank, sales and rent.",
  Ledger: "Every finalised entry, line by line, in date order.",
  "Trial balance": "A check that total debits equal total credits across all accounts.",
  "Opening balances": "What the business owned and owed on the day you started using Books.",
  Finalise: "Locks the document and adds it to your accounts. It cannot be edited afterwards, only cancelled with a reversal.",
  Reconcile: "Confirm that each line on your bank statement matches an entry in Books.",
  "Owed to you": "Money customers still have to pay you. Accountants call this receivables.",
  "You owe": "Money you still have to pay suppliers. Accountants call this payables.",
  VAT: "Value added tax. Only switch it on if the business is registered for VAT.",
  Debit: "The left side of an entry. Increases what you own or spend.",
  Credit: "The right side of an entry. Increases what you owe or earn.",
};
