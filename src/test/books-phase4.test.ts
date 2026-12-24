import { describe, expect, it } from "vitest";
import { allocationSchema, budgetVariance, creditSchema, journalSchema, journalTotals, needsApproval, periodSchema, previousPeriod, reminderMessage, reverseAnySchema, spreadPayment, withholdingSchema } from "@/lib/books-advanced";
import { readError } from "@/lib/form-errors";

const id = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
describe("Books Phase 4 rules", () => {
  it("a manual journal must balance and each line is either a debit or a credit", () => {
    const base = { date: "2026-03-01", memo: "Accrual" };
    expect(journalSchema.safeParse({ ...base, lines: [{ accountId: id, debit: 100, credit: 0 }, { accountId: other, debit: 0, credit: 100 }] }).success).toBe(true);
    const unbalanced = journalSchema.safeParse({ ...base, lines: [{ accountId: id, debit: 100, credit: 0 }, { accountId: other, debit: 0, credit: 90 }] });
    expect(unbalanced.success).toBe(false);
    if (!unbalanced.success) expect(readError(unbalanced.error, "x").fields["lines"]).toContain("Debits and credits must be equal");
    expect(journalSchema.safeParse({ ...base, lines: [{ accountId: id, debit: 100, credit: 100 }, { accountId: other, debit: 0, credit: 0 }] }).success).toBe(false);
    expect(journalSchema.safeParse({ ...base, lines: [{ accountId: id, debit: 100, credit: 0 }] }).success).toBe(false);
  });
  it("journal totals are compared in whole cents", () => {
    expect(journalTotals([{ debit: 0.1, credit: 0 }, { debit: 0.2, credit: 0 }, { debit: 0, credit: 0.3 }]).difference).toBe(0);
  });
  it("one payment is spread across the oldest documents first and never above what is unpaid", () => {
    const result = spreadPayment(1200, [{ id: "a", outstanding: 1000 }, { id: "b", outstanding: 500 }, { id: "c", outstanding: 300 }]);
    expect(result.allocations).toEqual({ a: 1000, b: 200 });
    expect(result.unallocated).toBe(0);
    expect(spreadPayment(2000, [{ id: "a", outstanding: 1000 }]).unallocated).toBe(1000);
  });
  it("a shared payment needs at least one positive amount", () => {
    const base = { partyId: id, date: "2026-03-01", accountId: other, reference: "", idempotencyKey: id };
    expect(allocationSchema.safeParse({ ...base, allocations: [] }).success).toBe(false);
    expect(allocationSchema.safeParse({ ...base, allocations: [{ documentId: id, amount: 0 }] }).success).toBe(false);
    expect(allocationSchema.safeParse({ ...base, allocations: [{ documentId: id, amount: 50 }] }).success).toBe(true);
  });
  it("approval is needed at or above the limit, and never when no limit is set", () => {
    expect(needsApproval(500, 500)).toBe(true);
    expect(needsApproval(499.99, 500)).toBe(false);
    expect(needsApproval(1_000_000, null)).toBe(false);
  });
  it("reversals and month closing need a reason of at least 5 characters", () => {
    expect(reverseAnySchema.safeParse({ type: "receipt", id, reason: "oops" }).success).toBe(false);
    expect(reverseAnySchema.safeParse({ type: "receipt", id, reason: "Bounced cheque" }).success).toBe(true);
    expect(periodSchema.safeParse({ periodId: id, status: "closed", reason: "" }).success).toBe(false);
  });
  it("credits and withholding tax need a positive amount", () => {
    const credit = { kind: "customer_credit", partyId: id, date: "2026-03-01", accountId: other, idempotencyKey: id };
    expect(creditSchema.safeParse({ ...credit, amount: 0 }).success).toBe(false);
    expect(creditSchema.safeParse({ ...credit, amount: "250" }).success).toBe(true);
    expect(withholdingSchema.safeParse({ direction: "customer", documentId: id, date: "2026-03-01", rate: 0, amount: 10, idempotencyKey: id }).success).toBe(false);
    expect(withholdingSchema.safeParse({ direction: "customer", documentId: id, date: "2026-03-01", rate: 6, amount: 10, idempotencyKey: id }).success).toBe(true);
  });
  it("budget difference is favourable when income is above or costs are below budget", () => {
    expect(budgetVariance("revenue", 1000, 1200)).toEqual({ difference: 200, favourable: true, used: 120 });
    expect(budgetVariance("operating_expense", 1000, 1200).favourable).toBe(false);
    expect(budgetVariance("operating_expense", 1000, 800).favourable).toBe(true);
    expect(budgetVariance("revenue", 0, 50).used).toBeNull();
  });
  it("the comparison period is the same length and ends the day before", () => {
    expect(previousPeriod("2026-03-01", "2026-03-31")).toEqual({ from: "2026-01-29", to: "2026-02-28" });
    expect(previousPeriod("2026-01-01", "2026-12-31")).toEqual({ from: "2025-01-01", to: "2025-12-31" });
  });
  it("a reminder names the invoice, amount and due date", () => {
    const message = reminderMessage("Acme", "INV-00001", "UGX 50,000", "2026-03-01", 1);
    expect(message).toContain("INV-00001");
    expect(message).toContain("UGX 50,000");
    expect(message).toContain("1 day ago");
  });
});
