import { describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { invoicePdf, receiptPdf } from "@/lib/invoice-pdf";
import type { InvoiceDocument } from "@/lib/books-daily";

const logo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAEklEQVR4nGNkYPjPgA0wYRUdtBIAOeoBB3bkz2kAAAAASUVORK5CYII=";
const document: InvoiceDocument = {
  business: { name: "Kampala Advisory Ltd", address: "Plot 1 Kampala Road\nKampala", phone: "0772 000000", email: "accounts@example.com", tin: "1000000000", vatNumber: "VAT-123", paymentInstructions: "Stanbic Bank, A/C 9030000000\nMobile money 0772 000000", logo },
  customer: { name: "Jinja Traders", address: "Main Street, Jinja", email: "buyer@example.com", telephone: "0752 000000", tin: "1000000001" },
  invoice: { id: "i", number: "INV-00012", status: "issued", paymentStatus: "partially_paid", issueDate: "2026-12-01", dueDate: "2026-12-31", reference: "PO-88", notes: "Thank you for your business.", taxMode: "exclusive", currency: "UGX", subtotal: 1000000, discount: 0, tax: 180000, total: 1180000, paid: 500000 },
  lines: [
    { description: "Advisory services for November", quantity: 10, unitPrice: 80000, discountRate: 0, net: 800000, tax: 144000, total: 944000, taxLabel: "VAT18 18%" },
    { description: "Workshop facilitation", quantity: 1, unitPrice: 200000, discountRate: 0, net: 200000, tax: 36000, total: 236000, taxLabel: "VAT18 18%" },
  ],
};
function bytes(blob: Blob) {
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}
describe("Invoice and receipt PDFs", () => {
  it("builds a real PDF for an invoice with a logo, lines, VAT and balance", async () => {
    const data = await bytes(await invoicePdf(document));
    expect(new TextDecoder().decode(data.slice(0, 5))).toBe("%PDF-");
    expect(data.length).toBeGreaterThan(3000);
    mkdirSync("/tmp/pdf-check", { recursive: true });
    writeFileSync("/tmp/pdf-check/invoice.pdf", data);
  });
  it("builds a real PDF receipt for a payment", async () => {
    const data = await bytes(await receiptPdf(document, { receiptNumber: 7, date: "2026-12-10", amount: 500000, reference: "MM-4411", account: "Mobile money" }));
    expect(new TextDecoder().decode(data.slice(0, 5))).toBe("%PDF-");
    writeFileSync("/tmp/pdf-check/receipt.pdf", data);
  });
});
