import { describe, expect, it } from "vitest";
import { z } from "zod";
import { readError } from "@/lib/form-errors";
import { customerSchema, invoiceSchema, receiptSchema } from "@/lib/books";
import { bankTransactionSchema, purchasePayloadSchema } from "@/lib/books-finance";

const organisationId = "00000000-0000-4000-8000-000000000001";
const legalEntityId = "00000000-0000-4000-8000-000000000002";
const failure = (schema: z.ZodTypeAny, value: unknown) => {
  const parsed = schema.safeParse(value);
  if (parsed.success) throw new Error("Expected the value to be rejected");
  return readError(parsed.error, "fallback");
};
const noJson = (text: string) => expect(text).not.toMatch(/[[{]|"code"|invalid_/);

describe("plain form errors", () => {
  it("puts a plain message on each invalid invoice field, never raw JSON", () => {
    const result = failure(invoiceSchema, {
      organisationId,
      legalEntityId,
      customerId: "",
      issueDate: "2027-01-10",
      dueDate: "2027-01-01",
      customerReference: "",
      notes: "",
      taxMode: "exclusive",
      lines: [{ description: "", revenueAccountId: "", quantity: 0, unitPrice: 5 }],
    });
    expect(result.fields["customerId"]).toBe("Select a customer");
    expect(result.fields["dueDate"]).toBe("The due date cannot be before the issue date");
    expect(result.fields["lines.0.description"]).toBe("Describe the product or service");
    expect(result.fields["lines.0.revenueAccountId"]).toBe("Choose a revenue account");
    expect(result.fields["lines.0.quantity"]).toBe("Enter an amount greater than 0");
    expect(result.message).toBe("Please check the highlighted fields.");
    for (const text of [result.message, ...Object.values(result.fields)]) noJson(text);
  });
  it("explains email, length and required problems in everyday words", () => {
    const result = failure(customerSchema, {
      organisationId,
      name: "A",
      email: "not-an-email",
      telephone: "",
      taxId: "",
      billingAddress: "",
    });
    expect(result.fields["name"]).toBe("Enter at least 2 characters");
    expect(result.fields["email"]).toBe("Enter a valid email address");
  });
  it("rejects a zero receipt and a same-account transfer with field messages", () => {
    const receipt = failure(receiptSchema, {
      organisationId,
      legalEntityId,
      invoiceId: organisationId,
      amount: 0,
      paymentDate: "2027-01-01",
      depositAccountId: "",
      reference: "",
      idempotencyKey: organisationId,
    });
    expect(receipt.fields["amount"]).toBe("Enter an amount greater than zero");
    expect(receipt.fields["depositAccountId"]).toBe("Choose the account the money went into");
    const transfer = failure(bankTransactionSchema, {
      accountId: organisationId,
      counterAccountId: organisationId,
      amount: 10,
      date: "2027-01-01",
      kind: "transfer",
      reference: "",
      idempotencyKey: organisationId,
    });
    expect(transfer.fields["counterAccountId"]).toBe("Choose two different accounts");
  });
  it("asks for a supplier instead of defaulting to one", () => {
    const result = failure(purchasePayloadSchema, {
      supplierId: "",
      issueDate: "2027-01-01",
      dueDate: "2027-01-01",
      reference: "",
      notes: "",
      taxMode: "exclusive",
      lines: [{ description: "Rent", accountId: organisationId, quantity: 1, unitPrice: 10 }],
    });
    expect(result.fields["supplierId"]).toBe("Select a supplier");
  });
  it("translates validation JSON thrown by the server and hides other raw payloads", () => {
    const schema = z.object({ name: z.string().min(2) });
    const parsed = schema.safeParse({ name: "" });
    if (parsed.success) throw new Error("unexpected");
    const fromServer = readError(new Error(parsed.error.message), "Unable to save");
    expect(fromServer.fields["name"]).toBe("Enter at least 2 characters");
    expect(readError(new Error('{"code":"PGRST"}'), "Unable to save").message).toBe(
      "Unable to save",
    );
    expect(readError(new Error("The date is outside an open accounting period"), "x").message).toBe(
      "The date is outside an open accounting period",
    );
  });
});
