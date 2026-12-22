import { describe, expect, it } from "vitest";
import { dateToday, financialYearRange, invoiceSchema } from "@/lib/books";
import { addedApplications, isAdded } from "@/lib/applications";

describe("organisation-local dates", () => {
  it("uses the organisation's time zone for today, not UTC", () => {
    // 21:30 UTC on 31 December is already 1 January in Kampala (UTC+3).
    const instant = new Date("2026-12-31T21:30:00Z");
    expect(dateToday("Africa/Kampala", instant)).toBe("2027-01-01");
    expect(dateToday("UTC", instant)).toBe("2026-12-31");
  });
  it("falls back safely for an unknown time zone", () => {
    expect(dateToday("Not/AZone", new Date("2026-06-01T10:00:00Z"))).toBe("2026-06-01");
  });
});

describe("financial year start month", () => {
  it("keeps a calendar year when the year starts in January", () => {
    expect(financialYearRange("2026-12-22", 1)).toEqual({ from: "2026-01-01", to: "2026-12-31" });
  });
  it("respects a July start on either side of the boundary", () => {
    expect(financialYearRange("2026-12-22", 7)).toEqual({ from: "2026-07-01", to: "2027-06-30" });
    expect(financialYearRange("2026-06-30", 7)).toEqual({ from: "2025-07-01", to: "2026-06-30" });
  });
  it("ends a March-start year on the last day of February, including leap years", () => {
    expect(financialYearRange("2027-05-01", 3).to).toBe("2028-02-29");
  });
});

describe("invoice drafts", () => {
  const base = {
    organisationId: "00000000-0000-4000-8000-000000000001",
    legalEntityId: "00000000-0000-4000-8000-000000000002",
    issueDate: "2027-01-05",
    dueDate: "2027-02-04",
    customerReference: "",
    notes: "",
    taxMode: "exclusive" as const,
    lines: [
      {
        description: "Advisory",
        revenueAccountId: "00000000-0000-4000-8000-000000000004",
        quantity: 1,
        unitPrice: 1000,
      },
    ],
  };
  it("does not accept an invoice without a chosen customer", () => {
    expect(invoiceSchema.safeParse({ ...base, customerId: "" }).success).toBe(false);
  });
  it("carries the one-time save key and accepts 2027 dates", () => {
    const parsed = invoiceSchema.parse({
      ...base,
      customerId: "00000000-0000-4000-8000-000000000003",
      idempotencyKey: "00000000-0000-4000-8000-000000000009",
    });
    expect(parsed.idempotencyKey).toBe("00000000-0000-4000-8000-000000000009");
  });
});

describe("applications on the dashboard", () => {
  const org = "00000000-0000-4000-8000-000000000001";
  const other = "00000000-0000-4000-8000-000000000002";
  it("shows nothing until the member adds an application", () => {
    expect(addedApplications([], org)).toEqual([]);
    expect(isAdded([], org, "books")).toBe(false);
  });
  it("shows an added application only in the organisation it was added for", () => {
    const rows = [{ organisation_id: org, app_key: "books", position: 0 }];
    expect(addedApplications(rows, org).map((app) => app.key)).toEqual(["books"]);
    expect(addedApplications(rows, other)).toEqual([]);
  });
  it("never lists a coming-soon application even if a row exists", () => {
    const rows = [{ organisation_id: org, app_key: "crm", position: 0 }];
    expect(addedApplications(rows, org)).toEqual([]);
  });
});
