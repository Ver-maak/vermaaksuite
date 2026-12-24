import { describe, expect, it } from "vitest";
import { accessDecisionSchema, accessRequestSchema, adminTabs, announcementSchema, describeChange, kycDecisionSchema, parseAdminSearch, planSchema, reasonSchema, staffAddSchema, staffCan, visibleTabs } from "@/lib/admin";

const id = "11111111-1111-4111-8111-111111111111";
const all = adminTabs.map((tab) => tab.permission);
describe("Operations area rules", () => {
  it("customers and staff without a second factor see no operations tabs", () => {
    expect(visibleTabs({ staff: false })).toEqual([]);
    expect(visibleTabs({ staff: true, role: "super_admin", secondFactor: false, permissions: all })).toEqual([]);
    expect(staffCan({ staff: true, role: "super_admin", secondFactor: false, permissions: all }, "orgs.suspend")).toBe(false);
    expect(staffCan({ staff: false, secondFactor: true, permissions: all }, "orgs.suspend")).toBe(false);
  });
  it("lower staff roles see only the tabs their permissions allow", () => {
    const readOnly = visibleTabs({ staff: true, role: "read_only", secondFactor: true, permissions: ["overview.view", "orgs.view", "users.view", "support.view", "plans.view"] }).map((tab) => tab.key);
    expect(readOnly).toEqual(["overview", "organisations", "users", "support", "plans"]);
    expect(readOnly).not.toContain("staff");
    expect(readOnly).not.toContain("audit");
    expect(visibleTabs({ staff: true, role: "super_admin", secondFactor: true, permissions: all })).toHaveLength(adminTabs.length);
  });
  it("suspension, deactivation and staff changes need a reason", () => {
    expect(reasonSchema.safeParse({ id, reason: "no" }).success).toBe(false);
    expect(reasonSchema.safeParse({ id, reason: "Suspected misuse" }).success).toBe(true);
    expect(staffAddSchema.safeParse({ email: "not-an-email", role: "support", reason: "New hire in support" }).success).toBe(false);
    expect(staffAddSchema.safeParse({ email: "Person@Example.com", role: "owner", reason: "New hire in support" }).success).toBe(false);
  });
  it("approved Super Admin candidates may use non-Vermaak email domains", () => {
    for (const email of ["Approved.Person@gmail.com", "Approved.Person@outlook.com", "Approved.Person@example.org"]) {
      const result = staffAddSchema.safeParse({ email, role: "super_admin", reason: "Approved to manage staff" });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.email).toBe(email.toLowerCase());
    }
  });
  it("support access needs a real explanation and 1 to 72 hours", () => {
    expect(accessRequestSchema.safeParse({ id, reason: "look" }).success).toBe(false);
    expect(accessDecisionSchema.safeParse({ grantId: id, approve: true, hours: 0 }).success).toBe(false);
    expect(accessDecisionSchema.safeParse({ grantId: id, approve: true, hours: 73 }).success).toBe(false);
    expect(accessDecisionSchema.safeParse({ grantId: id, approve: true, hours: "24" }).success).toBe(true);
  });
  it("a KYC rejection or request for information must say what is needed", () => {
    expect(kycDecisionSchema.safeParse({ id, decision: "approved", notes: "", internalNotes: "" }).success).toBe(true);
    expect(kycDecisionSchema.safeParse({ id, decision: "rejected", notes: "", internalNotes: "" }).success).toBe(false);
    expect(kycDecisionSchema.safeParse({ id, decision: "", notes: "", internalNotes: "" }).success).toBe(false);
  });
  it("plans take whole positive limits or none", () => {
    const base = { id, plan: "starter", status: "trial", trialEndsOn: "", notes: "", reason: "Agreed by phone" };
    expect(planSchema.safeParse({ ...base, memberLimit: "", entityLimit: "" }).success).toBe(true);
    expect(planSchema.safeParse({ ...base, memberLimit: "0", entityLimit: "" }).success).toBe(false);
    expect(planSchema.safeParse({ ...base, memberLimit: "2.5", entityLimit: "" }).success).toBe(false);
  });
  it("an announcement for chosen organisations needs at least one and must end in the future", () => {
    const base = { title: "Maintenance", body: "Brief downtime tonight", kind: "maintenance", endsAt: new Date(Date.now() + 86_400_000).toISOString() };
    expect(announcementSchema.safeParse({ ...base, audience: "selected", organisationIds: [] }).success).toBe(false);
    expect(announcementSchema.safeParse({ ...base, audience: "all", organisationIds: [] }).success).toBe(true);
    expect(announcementSchema.safeParse({ ...base, audience: "all", organisationIds: [], endsAt: "2020-01-01T00:00:00Z" }).success).toBe(false);
  });
  it("audit values read as plain text and the address keeps only known fields", () => {
    expect(describeChange({ status: "active" })).toBe("status: active");
    expect(describeChange(null)).toBe("—");
    expect(parseAdminSearch({ tab: "users", id, evil: "x", page: 3 })).toEqual({ tab: "users", id });
  });
});
