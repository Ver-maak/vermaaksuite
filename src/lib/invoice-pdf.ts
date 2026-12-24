import type { InvoiceDocument } from "./books-daily";
import { formatMoney } from "./books";

type Receipt = { receiptNumber: number; date: string; amount: number; reference: string; account: string };
const stateLabel = (document: InvoiceDocument) =>
  document.invoice.status === "void" ? "CANCELLED" : document.invoice.status === "draft" ? "DRAFT" : document.invoice.paymentStatus === "paid" ? "PAID" : "";

async function start(document: InvoiceDocument, title: string, number: string) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const { business, customer } = document;
  let top = 18;
  if (business.logo) {
    try {
      const props = pdf.getImageProperties(business.logo);
      const height = 18;
      const width = Math.min(50, (props.width / props.height) * height);
      pdf.addImage(business.logo, props.fileType, 14, 12, width, height);
      top = 36;
    } catch {
      top = 18;
    }
  }
  pdf.setFont("helvetica", "bold").setFontSize(13).text(business.name, 14, top);
  pdf.setFont("helvetica", "normal").setFontSize(9).setTextColor(90);
  const lines = [
    ...pdf.splitTextToSize(business.address, 80),
    business.phone,
    business.email,
    business.tin ? `TIN: ${business.tin}` : "",
    business.vatNumber ? `VAT No: ${business.vatNumber}` : "",
  ].filter(Boolean) as string[];
  pdf.text(lines, 14, top + 5);
  pdf.setTextColor(20).setFont("helvetica", "bold").setFontSize(20).text(title, 196, 20, { align: "right" });
  pdf.setFontSize(11).text(number, 196, 27, { align: "right" });
  const below = top + 8 + lines.length * 4.2;
  pdf.setFontSize(9).setTextColor(90).setFont("helvetica", "normal").text(title === "RECEIPT" ? "RECEIVED FROM" : "BILL TO", 14, below);
  pdf.setTextColor(20).setFont("helvetica", "bold").setFontSize(11).text(customer.name, 14, below + 5);
  pdf.setFont("helvetica", "normal").setFontSize(9).setTextColor(90);
  const who = [...pdf.splitTextToSize(customer.address, 80), customer.telephone, customer.email, customer.tin ? `TIN: ${customer.tin}` : ""].filter(Boolean) as string[];
  pdf.text(who, 14, below + 10);
  return { pdf, autoTable, y: below + 12 + who.length * 4.2, metaY: below };
}

/** Builds the invoice as an A4 PDF from its data, so it looks the same on every device. */
export async function invoicePdf(document: InvoiceDocument, kind: "invoice" | "quotation" = "invoice") {
  const quote = kind === "quotation";
  const { invoice, business } = document;
  const { pdf, autoTable, y, metaY } = await start(document, quote ? "QUOTATION" : "INVOICE", invoice.number);
  const money = (value: number) => formatMoney(value, invoice.currency);
  const meta: [string, string][] = [[quote ? "Quotation date" : "Invoice date", invoice.issueDate], [quote ? "Valid until" : "Due date", invoice.dueDate], ...(invoice.reference ? ([["Reference", invoice.reference]] as [string, string][]) : [])];
  pdf.setFontSize(9);
  meta.forEach(([label, value], index) => {
    pdf.setTextColor(90).text(label, 150, metaY + index * 5);
    pdf.setTextColor(20).text(value, 196, metaY + index * 5, { align: "right" });
  });
  const stamp = quote ? "" : stateLabel(document);
  if (stamp) pdf.setFont("helvetica", "bold").setFontSize(12).setTextColor(stamp === "PAID" ? 20 : 170, stamp === "PAID" ? 120 : 40, 60).text(stamp, 196, metaY + meta.length * 5 + 3, { align: "right" });
  const hasTax = invoice.tax > 0 || document.lines.some((line) => line.taxLabel);
  const hasDiscount = document.lines.some((line) => line.discountRate > 0);
  autoTable(pdf, {
    startY: Math.max(y, metaY + 24),
    head: [["Description", "Qty", "Unit price", ...(hasDiscount ? ["Disc."] : []), ...(hasTax ? ["VAT"] : []), "Amount"]],
    body: document.lines.map((line) => [line.description, String(line.quantity), money(line.unitPrice), ...(hasDiscount ? [`${line.discountRate}%`] : []), ...(hasTax ? [line.taxLabel || "—"] : []), money(line.total)]),
    styles: { fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [22, 52, 82], textColor: 255 },
    columnStyles: { 0: { cellWidth: "auto" }, [3 + Number(hasDiscount) + Number(hasTax)]: { halign: "right" }, 1: { halign: "right" }, 2: { halign: "right" } },
    margin: { left: 14, right: 14 },
  });
  let at = ((pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY ?? 100) + 8;
  if (at > 235) {
    pdf.addPage();
    at = 20;
  }
  const totals: [string, number, boolean][] = [["Subtotal", invoice.subtotal, false], ...(invoice.discount > 0 ? ([["Discount included", invoice.discount, false]] as [string, number, boolean][]) : []), ...(hasTax ? ([["VAT", invoice.tax, false]] as [string, number, boolean][]) : []), ["Total", invoice.total, true], ["Paid", invoice.paid, false], ["Balance due", Math.max(0, invoice.total - invoice.paid), true]];
  totals.forEach(([label, value, bold], index) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal").setFontSize(bold ? 10.5 : 9.5).setTextColor(bold ? 20 : 90);
    pdf.text(label, 130, at + index * 6);
    pdf.text(money(value), 196, at + index * 6, { align: "right" });
  });
  pdf.setFont("helvetica", "normal").setFontSize(9);
  let left = at;
  for (const [heading, body] of [["Payment instructions", business.paymentInstructions], ["Notes", invoice.notes]] as const) {
    if (!body) continue;
    pdf.setTextColor(20).setFont("helvetica", "bold").text(heading, 14, left);
    const text = pdf.splitTextToSize(body, 100) as string[];
    pdf.setFont("helvetica", "normal").setTextColor(90).text(text, 14, left + 5);
    left += 9 + text.length * 4.2;
  }
  return pdf.output("blob");
}

/** A receipt for one payment recorded against an invoice. */
export async function receiptPdf(document: InvoiceDocument, receipt: Receipt) {
  const { invoice } = document;
  const { pdf, y } = await start(document, "RECEIPT", `RCT-${String(receipt.receiptNumber).padStart(5, "0")}`);
  const money = (value: number) => formatMoney(value, invoice.currency);
  const rows: [string, string][] = [
    ["Date received", receipt.date],
    ["Amount received", money(receipt.amount)],
    ["Paid into", receipt.account],
    ...(receipt.reference ? ([["Reference", receipt.reference]] as [string, string][]) : []),
    ["For invoice", invoice.number],
    ["Invoice total", money(invoice.total)],
    ["Balance still due", money(Math.max(0, invoice.total - invoice.paid))],
  ];
  rows.forEach(([label, value], index) => {
    const bold = index === 1;
    pdf.setFont("helvetica", bold ? "bold" : "normal").setFontSize(bold ? 12 : 10).setTextColor(90).text(label, 14, y + 10 + index * 8);
    pdf.setTextColor(20).text(value, 196, y + 10 + index * 8, { align: "right" });
  });
  pdf.setFont("helvetica", "normal").setFontSize(9).setTextColor(90).text("Thank you for your payment.", 14, y + 16 + rows.length * 8);
  return pdf.output("blob");
}
