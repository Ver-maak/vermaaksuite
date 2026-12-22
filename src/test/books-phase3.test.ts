import { describe, expect, it } from "vitest";
import {
  guessMapping,
  importTemplate,
  linkState,
  openingTotals,
  readImportRows,
  resolveBooksNav,
  setupSteps,
  shareMessage,
  shareSchema,
  whatsappLink,
  type ImportContext,
  type InvoiceDocument,
} from "@/lib/books-daily";
import { parseBooksSearch } from "@/lib/books-nav";
import { parseCsvGrid } from "@/lib/books-finance";
import { formatMoney } from "@/lib/books";

const context: ImportContext = {
  accounts: [
    { id: "a-bank", code: "1100", active: true, account_type: "asset", system_key: "bank" },
    { id: "a-ar", code: "1200", active: true, account_type: "asset", system_key: "accounts_receivable" },
    { id: "a-equity", code: "3000", active: true, account_type: "equity", system_key: "opening_balance_equity" },
    { id: "a-sales", code: "4000", active: true, account_type: "revenue", system_key: "sales_revenue" },
    { id: "a-old", code: "9000", active: false, account_type: "asset", system_key: null },
  ],
  taxes: [{ code: "VAT18" }],
};
const grid = (csv: string) => parseCsvGrid(csv);

describe("Books navigation in the address", () => {
  it("keeps the section, page, open record and filters", () => {
    expect(parseBooksSearch({ org: "o", section: "sales", tab: "customers", record: "r", q: "kam", page: "2", junk: "x", sort: 5 })).toEqual({ org: "o", section: "sales", tab: "customers", record: "r", q: "kam", page: "2" });
  });
  it("falls back to the first valid section and page", () => {
    expect(resolveBooksNav({})).toEqual({ section: "overview", tab: "" });
    expect(resolveBooksNav({ section: "sales" })).toEqual({ section: "sales", tab: "invoices" });
    expect(resolveBooksNav({ section: "sales", tab: "nonsense" })).toEqual({ section: "sales", tab: "invoices" });
    expect(resolveBooksNav({ section: "nonsense", tab: "customers" })).toEqual({ section: "overview", tab: "" });
    expect(resolveBooksNav({ section: "accounting", tab: "opening" })).toEqual({ section: "accounting", tab: "opening" });
  });
});
describe("Invoice sharing", () => {
  const document: InvoiceDocument = {
    business: { name: "Kampala Advisory", address: "", phone: "", email: "", tin: "", vatNumber: "", paymentInstructions: "", logo: "" },
    customer: { name: "Jane", address: "", email: "", telephone: "0772 123456", tin: "" },
    invoice: { id: "i", number: "INV-00007", status: "issued", paymentStatus: "partially_paid", issueDate: "2026-12-01", dueDate: "2026-12-31", reference: "", notes: "", taxMode: "exclusive", currency: "UGX", subtotal: 100000, discount: 0, tax: 0, total: 100000, paid: 40000 },
    lines: [],
  };
  it("turns a local Ugandan number into an international WhatsApp link", () => {
    expect(whatsappLink("0772 123456", "Hi")).toBe("https://wa.me/256772123456?text=Hi");
    expect(whatsappLink("+256 772 123456", "Hi")).toBe("https://wa.me/256772123456?text=Hi");
    expect(whatsappLink("", "Hi there")).toBe("https://wa.me/?text=Hi%20there");
    expect(whatsappLink("12", "Hi")).toBe("https://wa.me/?text=Hi");
  });
  it("prefills a message with the invoice number, amount, balance, due date and link", () => {
    const text = shareMessage(document, "https://example.test/invoice/abc", formatMoney);
    expect(text).toContain("INV-00007");
    expect(text).toContain("UGX 100,000.00");
    expect(text).toContain("balance UGX 60,000.00");
    expect(text).toContain("2026-12-31");
    expect(text).toContain("https://example.test/invoice/abc");
  });
  it("treats a link as active only until it expires or is switched off", () => {
    const now = new Date("2026-12-22T12:00:00Z");
    expect(linkState({ expiresAt: "2026-12-23T00:00:00Z", revokedAt: null }, now)).toBe("active");
    expect(linkState({ expiresAt: "2026-12-22T11:59:59Z", revokedAt: null }, now)).toBe("expired");
    expect(linkState({ expiresAt: "2026-12-23T00:00:00Z", revokedAt: "2026-12-22T10:00:00Z" }, now)).toBe("revoked");
  });
  it("limits how long a link can last to between 1 and 90 days", () => {
    const base = { organisationId: "00000000-0000-4000-8000-000000000001", legalEntityId: "00000000-0000-4000-8000-000000000002", invoiceId: "00000000-0000-4000-8000-000000000003" };
    expect(shareSchema.safeParse({ ...base, days: 30 }).success).toBe(true);
    expect(shareSchema.safeParse({ ...base, days: 0 }).success).toBe(false);
    expect(shareSchema.safeParse({ ...base, days: 91 }).success).toBe(false);
  });
});
describe("Imports", () => {
  it("offers a template whose headings map back without manual work", () => {
    for (const kind of ["customers", "suppliers", "items", "opening"] as const) {
      const rows = grid(importTemplate(kind).replace("\uFEFF", ""));
      const mapping = guessMapping(rows[0] ?? [], kind);
      expect(Object.values(mapping).every((index) => index >= 0)).toBe(true);
      expect(readImportRows(rows, mapping, kind, context).every((row) => !row.errors.length)).toBe(true);
    }
  });
  it("recognises common alternative headings", () => {
    expect(guessMapping(["Company", "Phone", "E-mail"], "customers")).toMatchObject({ name: 0, telephone: 1, email: 2, taxId: -1 });
  });
  it("reports every problem against its file row and keeps good rows", () => {
    const rows = grid("Name,Email\nAcme Ltd,ok@example.com\n,missing@example.com\nB,bad-email\nAcme Ltd,\n\n");
    const read = readImportRows(rows, guessMapping(rows[0] ?? [], "customers"), "customers", context);
    expect(read.map((row) => row.line)).toEqual([2, 3, 4, 5]);
    expect(read[0]?.errors).toEqual([]);
    expect(read[1]?.errors).toContain("Name is missing");
    expect(read[2]?.errors).toEqual(expect.arrayContaining(["Name needs at least 2 characters", "Email is not valid"]));
    expect(read[3]?.errors).toContain("This name appears earlier in the file");
  });
  it("checks product prices, types, income accounts and tax codes", () => {
    const rows = grid("Name,Type,Price,Income account code,Tax code\nAdvice,service,\"150,000\",4000,VAT18\nWidget,thing,-5,1100,NOPE");
    const read = readImportRows(rows, guessMapping(rows[0] ?? [], "items"), "items", context);
    expect(read[0]?.errors).toEqual([]);
    expect(read[1]?.errors).toEqual(expect.arrayContaining(["Price must be a number of zero or more", "Type must be product or service", "1100 is not an income account", "NOPE is not a tax code"]));
  });
});
describe("Opening balances", () => {
  const read = (csv: string) => {
    const rows = grid(csv);
    return readImportRows(rows, guessMapping(rows[0] ?? [], "opening"), "opening", context);
  };
  it("can be posted only when total debits equal total credits", () => {
    const balanced = read("Account code,Debit,Credit\n1100,\"5,000,000.10\",\n3000,,5000000.10");
    expect(balanced.every((row) => !row.errors.length)).toBe(true);
    expect(openingTotals(balanced)).toEqual({ debit: 5000000.1, credit: 5000000.1, balanced: true });
    expect(balanced[0]?.accountId).toBe("a-bank");
    const off = read("Account code,Debit,Credit\n1100,5000000,\n3000,,4999999.99");
    expect(openingTotals(off).balanced).toBe(false);
    expect(openingTotals([]).balanced).toBe(false);
  });
  it("rejects unknown or archived accounts, both-sided lines and duplicate accounts", () => {
    const rows = read("Account code,Debit,Credit\n7777,100,\n9000,100,\n1100,100,100\n1100,50,\n3000,,");
    expect(rows[0]?.errors).toContain("Account 7777 is not in your chart of accounts");
    expect(rows[1]?.errors).toContain("Account 9000 is archived");
    expect(rows[2]?.errors).toContain("Enter either a debit or a credit, not both and not neither");
    expect(rows[3]?.errors).toContain("This account appears earlier in the file");
    expect(rows[4]?.errors).toContain("Enter either a debit or a credit, not both and not neither");
  });
  it("keeps customer and supplier balances out of opening balances", () => {
    expect(read("Account code,Debit,Credit\n1200,100,")[0]?.errors[0]).toContain("individually");
  });
});
describe("Guided setup", () => {
  it("ticks steps from real records and has seven steps", () => {
    const fresh = setupSteps({ businessName: "", hasLogo: false, yearCount: 1, vatOn: false, moneyAccounts: 3, openingPosted: false, customers: 0, invoices: 0 });
    expect(fresh).toHaveLength(7);
    expect(fresh.filter((step) => !step.done).map((step) => step.key)).toEqual(["business", "opening", "customer", "invoice"]);
    const ready = setupSteps({ businessName: "Acme", hasLogo: true, yearCount: 2, vatOn: true, moneyAccounts: 3, openingPosted: true, customers: 4, invoices: 9 });
    expect(ready.every((step) => step.done)).toBe(true);
  });
});
