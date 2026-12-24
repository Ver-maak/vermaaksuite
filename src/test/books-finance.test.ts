import { describe, expect, it } from "vitest";
import { ageingBuckets, financeActionSchema, mapStatementGrid, parseCsvGrid, purchasePayloadSchema, purchaseTotals, statementImportSchema } from "@/lib/books-finance";
const org = "00000000-0000-4000-8000-000000000001", entity = "00000000-0000-4000-8000-000000000002", account = "00000000-0000-4000-8000-000000000003";
const line = { description: "Services", accountId: account, quantity: 1, unitPrice: 118000, discountRate: 0, taxRateId: account };
const tax = { id: account, rate: 18, code: "VAT18", name: "VAT", effective_from: "2000-01-01", effective_to: null, active: true };
describe("Books purchases", () => {
  it("extracts 18,000 VAT from a 118,000 inclusive purchase", () => { expect(purchaseTotals([line], [tax], "inclusive")).toEqual({ net: 100000, tax: 18000, total: 118000 }); });
  it("rounds decimal half cents consistently with accounting", () => { expect(purchaseTotals([{ ...line, unitPrice: 1.005, taxRateId: "" }], [], "exclusive").total).toBe(1.01); });
  it("keeps untaxed purchases untaxed", () => { expect(purchaseTotals([{ ...line, taxRateId: "" }], [tax], "exclusive").tax).toBe(0); });
  it("rejects a purchase due before its issue date", () => { expect(purchasePayloadSchema.safeParse({ supplierId: account, issueDate: "2026-12-06", dueDate: "2026-12-05", reference: "", notes: "", taxMode: "exclusive", lines: [line] }).success).toBe(false); });
  it("requires unique keys for supplier payments", () => { expect(financeActionSchema.safeParse({ organisationId: org, legalEntityId: entity, action: "payBill", id: account, payload: { amount: 100, paymentDate: "2026-12-06", accountId: account, reference: "" } }).success).toBe(false); });
});
describe("Books banking and statements", () => {
  it("rejects transfers to the same account", () => { expect(financeActionSchema.safeParse({ organisationId: org, legalEntityId: entity, action: "bankTransaction", payload: { accountId: account, counterAccountId: account, amount: 100, date: "2026-12-06", kind: "transfer", reference: "", idempotencyKey: org } }).success).toBe(false); });
  it("maps quoted CSV amounts and day/month/year dates", () => { const grid = parseCsvGrid('Date,Amount,Description\n06/12/2026,"1,500.25","Deposit, customer"'); expect(mapStatementGrid(grid, { date: "Date", amount: "Amount", description: "Description", reference: "", debit: "", credit: "" })).toEqual([{ date: "2026-12-06", amount: 1500.25, description: "Deposit, customer", reference: "" }]); });
  it("maps money out as negative and money in as positive", () => { expect(mapStatementGrid([["Date", "Debit", "Credit"], ["2026-12-06", 500, 0]], { date: "Date", amount: "", debit: "Debit", credit: "Credit", description: "", reference: "" })[0]?.amount).toBe(-500); });
  it("requires closing balance to equal opening plus movements", () => { const payload = { accountId: account, name: "December", from: "2026-12-01", to: "2026-12-31", openingBalance: 1000, closingBalance: 1499, rows: [{ date: "2026-12-06", amount: 500, description: "Deposit", reference: "" }] }; expect(statementImportSchema.safeParse(payload).success).toBe(false); expect(statementImportSchema.safeParse({ ...payload, closingBalance: 1500 }).success).toBe(true); });
  it("rejects invalid calendar dates", () => { expect(() => mapStatementGrid([["Date", "Amount"], ["2026-02-30", 500]], { date: "Date", amount: "Amount", debit: "", credit: "", description: "", reference: "" })).toThrow(); });
  it("rejects statement transactions outside the selected period", () => { expect(statementImportSchema.safeParse({ accountId: account, name: "December", from: "2026-12-01", to: "2026-12-31", openingBalance: 0, closingBalance: 100, rows: [{ date: "2026-11-30", amount: 100, description: "", reference: "" }] }).success).toBe(false); });
});
describe("Books ageing", () => {
  it("uses current, 1–30, 31–60, 61–90 and over 90 day buckets", () => { const rows = [0, 30, 31, 60, 61, 90, 91].map((days, index) => ({ id: String(index), reference: "Bill", partyId: account, partyName: "Supplier", dueDate: "2026-12-01", daysOverdue: days, outstanding: 100 })); expect(ageingBuckets(rows)).toEqual([100, 100, 200, 200, 100]); });
  it("takes an unused credit off the not-overdue total", () => { const base = { partyId: account, partyName: "Customer", dueDate: "2026-12-01" }; expect(ageingBuckets([{ ...base, id: "1", reference: "INV-1", daysOverdue: 0, outstanding: 1000 }, { ...base, id: "2", reference: "CN-1", daysOverdue: 0, outstanding: -300 }])).toEqual([700, 0, 0, 0, 0]); });
});
