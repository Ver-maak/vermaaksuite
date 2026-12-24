import { describe, expect, it } from "vitest";
import {
  calculateInvoiceTotals,
  invoiceSchema,
  receiptSchema,
  booksSettingsSchema,
} from "@/lib/books";
import { permissionKeys } from "@/lib/team";

const organisationId = "00000000-0000-4000-8000-000000000001";
const legalEntityId = "00000000-0000-4000-8000-000000000002";
const customerId = "00000000-0000-4000-8000-000000000003";
const revenueAccountId = "00000000-0000-4000-8000-000000000004";
const taxRateId = "00000000-0000-4000-8000-000000000005";
const baseInvoice = {
  organisationId,
  legalEntityId,
  customerId,
  issueDate: "2026-12-04",
  dueDate: "2027-01-03",
  customerReference: "",
  notes: "",
  taxMode: "exclusive" as const,
};
const tax = {
  id: taxRateId,
  rate: 18,
  code: "VAT18",
  name: "Uganda standard VAT",
  effective_from: "2000-01-01",
  effective_to: null,
  active: true,
};

describe("Books financial calculations", () => {
  it("calculates an 18% VAT-exclusive discounted invoice exactly", () => {
    const totals = calculateInvoiceTotals(
      [
        {
          description: "Advisory",
          revenueAccountId,
          quantity: 2,
          unitPrice: 50000,
          discountRate: 10,
          taxRateId,
        },
      ],
      [tax],
      "exclusive",
    );
    expect(totals).toEqual({ subtotal: 90000, discount: 10000, tax: 16200, total: 106200 });
  });
  it("separates net revenue and VAT from a tax-inclusive price", () => {
    const totals = calculateInvoiceTotals(
      [
        {
          description: "Advisory",
          revenueAccountId,
          quantity: 1,
          unitPrice: 118000,
          discountRate: 0,
          taxRateId,
        },
      ],
      [tax],
      "inclusive",
    );
    expect(totals).toEqual({ subtotal: 100000, discount: 0, tax: 18000, total: 118000 });
  });
  it("keeps VAT off when no tax rate is selected", () => {
    expect(
      calculateInvoiceTotals(
        [
          {
            description: "Advisory",
            revenueAccountId,
            quantity: 1,
            unitPrice: 25000,
            discountRate: 0,
            taxRateId: "",
          },
        ],
        [tax],
        "exclusive",
      ).tax,
    ).toBe(0);
  });
});
describe("Books controls", () => {
  it("rejects an invoice due before its issue date", () => {
    expect(
      invoiceSchema.safeParse({
        ...baseInvoice,
        dueDate: "2026-12-03",
        lines: [
          {
            description: "Advisory",
            revenueAccountId,
            quantity: 1,
            unitPrice: 1000,
            discountRate: 0,
            taxRateId: "",
          },
        ],
      }).success,
    ).toBe(false);
  });
  it("requires an idempotency key for every receipt", () => {
    expect(
      receiptSchema.safeParse({
        organisationId,
        legalEntityId,
        invoiceId: customerId,
        amount: 100,
        paymentDate: "2026-12-04",
        depositAccountId: revenueAccountId,
        reference: "",
        idempotencyKey: "repeated",
      }).success,
    ).toBe(false);
  });
  it("requires a tax registration number before VAT is enabled", () => {
    expect(
      booksSettingsSchema.safeParse({
        organisationId,
        legalEntityId,
        invoicePrefix: "INV-",
        paymentTermsDays: 30,
        taxRegistered: true,
        taxRegistrationNumber: "",
      }).success,
    ).toBe(false);
  });
  it("separates Books viewing, management and posting permissions", () => {
    expect(permissionKeys.filter((key) => key.startsWith("books."))).toEqual([
      "books.view",
      "books.manage",
      "books.post",
      "books.approve",
      "books.close",
    ]);
  });
});
