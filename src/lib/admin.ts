import { z } from "zod";

/** Vermaak staff area: views and actions, each permission-checked and logged in the database. */
export const adminViews = ["overview", "organisations", "organisation", "users", "user", "kyc", "apps", "tickets", "ticket", "plans", "announcements", "health", "audit", "staff"] as const;
export type AdminView = (typeof adminViews)[number];
export const adminActions = ["org.suspend", "org.reactivate", "user.deactivate", "user.reactivate", "user.password_reset", "invitation.renew", "kyc.decide", "app.release", "app.flag", "app.access", "ticket.update", "ticket.reply", "plan.save", "announcement.save", "announcement.cancel", "staff.add", "staff.role", "staff.remove", "access.request", "access.end"] as const;
export type AdminAction = (typeof adminActions)[number];
export const staffRoles = ["super_admin", "operations", "support", "finance", "read_only"] as const;
export const staffRoleLabels: Record<string, string> = { super_admin: "Super Admin", operations: "Operations", support: "Support", finance: "Finance", read_only: "Read-only" };
export const staffRoleNotes: Record<string, string> = {
  super_admin: "Everything, including managing staff.",
  operations: "Organisations, users, KYC, applications, announcements, health and the audit log.",
  support: "Support tickets, and owner-approved read-only access to a customer's records.",
  finance: "Plans, trials and limits.",
  read_only: "Can look at organisations, users, tickets and plans. Cannot change anything.",
};
export const adminTabs = [
  { key: "overview", label: "Overview", permission: "overview.view" },
  { key: "organisations", label: "Organisations", permission: "orgs.view" },
  { key: "users", label: "Users", permission: "users.view" },
  { key: "kyc", label: "KYC", permission: "kyc.review" },
  { key: "apps", label: "Applications", permission: "apps.manage" },
  { key: "support", label: "Support", permission: "support.view" },
  { key: "plans", label: "Plans", permission: "plans.view" },
  { key: "announcements", label: "Announcements", permission: "announcements.manage" },
  { key: "health", label: "System health", permission: "health.view" },
  { key: "audit", label: "Audit log", permission: "audit.view" },
  { key: "staff", label: "Staff", permission: "staff.manage" },
] as const;
export type AdminTab = (typeof adminTabs)[number]["key"];
export type StaffStatus = { staff: boolean; role?: string; secondFactor?: boolean; permissions?: string[] };
/** The tabs a staff member may open; none for customers or before the second sign-in step. */
export function visibleTabs(status: StaffStatus) {
  if (!status.staff || !status.secondFactor) return [];
  return adminTabs.filter((tab) => (status.permissions ?? []).includes(tab.permission));
}
export const staffCan = (status: StaffStatus, permission: string) => Boolean(status.staff && status.secondFactor && (status.permissions ?? []).includes(permission));
export type AdminSearch = { tab?: string; id?: string; q?: string; filter?: string; page?: string; from?: string; to?: string };
export function parseAdminSearch(search: Record<string, unknown>): AdminSearch {
  const result: AdminSearch = {};
  for (const key of ["tab", "id", "q", "filter", "page", "from", "to"] as const) {
    const value = search[key];
    if (typeof value === "string" && value) result[key] = value;
  }
  return result;
}

const reason = z.string().trim().min(5, "Give a reason of at least 5 characters").max(500, "Keep the reason under 500 characters");
export const reasonSchema = z.object({ id: z.string().uuid(), reason });
export const accessRequestSchema = z.object({ id: z.string().uuid(), reason: z.string().trim().min(10, "Explain why access is needed, in at least 10 characters").max(500, "Keep the reason under 500 characters") });
export const kycDecisionSchema = z
  .object({ id: z.string().uuid(), decision: z.enum(["approved", "rejected", "more_information"], { errorMap: () => ({ message: "Choose a decision" }) }), notes: z.string().trim().max(1000, "Keep the note under 1,000 characters"), internalNotes: z.string().trim().max(1000, "Keep the note under 1,000 characters") })
  .refine((value) => value.decision === "approved" || value.notes.length >= 5, { message: "Tell the organisation what is needed", path: ["notes"] });
export const releaseSchema = z.object({ app: z.string().min(2), status: z.enum(["coming_soon", "early_access", "released", "paused"]), reason });
export const flagSchema = z.object({ app: z.string().min(2), flag: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/, "Use a short name in lower case, such as new_reports"), on: z.boolean(), reason: z.string().default("") });
export const appAccessSchema = z.object({ id: z.string().uuid(), app: z.string().min(2, "Choose an application"), access: z.enum(["", "early_access", "blocked"]), reason });
export const ticketReplySchema = z.object({ id: z.string().uuid(), body: z.string().trim().min(1, "Write a message").max(4000, "Keep the message under 4,000 characters"), internal: z.boolean() });
const optionalCount = z.union([z.literal(""), z.coerce.number().int("Enter a whole number").positive("Enter a number greater than zero").max(100000)]).transform((value) => (value === "" ? "" : String(value)));
export const planSchema = z.object({
  id: z.string().uuid(),
  plan: z.enum(["free", "starter", "business", "enterprise"]),
  status: z.enum(["trial", "active", "past_due", "cancelled"]),
  trialEndsOn: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date")]),
  memberLimit: optionalCount,
  entityLimit: optionalCount,
  notes: z.string().trim().max(1000, "Keep notes under 1,000 characters"),
  reason,
});
export const announcementSchema = z
  .object({
    title: z.string().trim().min(3, "Enter a title of at least 3 characters").max(160, "Keep the title under 160 characters"),
    body: z.string().trim().min(3, "Write the message").max(2000, "Keep the message under 2,000 characters"),
    kind: z.enum(["info", "maintenance"]),
    audience: z.enum(["all", "selected"]),
    organisationIds: z.array(z.string().uuid()).max(500),
    endsAt: z.string().min(10, "Choose when it ends"),
  })
  .refine((value) => value.audience === "all" || value.organisationIds.length > 0, { message: "Choose at least one organisation", path: ["organisationIds"] })
  .refine((value) => !Number.isNaN(Date.parse(value.endsAt)) && Date.parse(value.endsAt) > Date.now(), { message: "Choose an end in the future", path: ["endsAt"] });
export const staffAddSchema = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email address"), role: z.enum(staffRoles), reason });
export const staffRoleSchema = z.object({ id: z.string().uuid(), role: z.enum(staffRoles), reason });
export const supportReplySchema = z.object({ requestId: z.string().uuid(), body: z.string().trim().min(1, "Write a message").max(4000, "Keep the message under 4,000 characters") });
export const accessDecisionSchema = z.object({ grantId: z.string().uuid(), approve: z.boolean(), hours: z.coerce.number().int().min(1, "Choose at least 1 hour").max(72, "Choose 72 hours or fewer") });
export const releaseLabels: Record<string, string> = { coming_soon: "Coming soon", early_access: "Early access", released: "Released", paused: "Paused" };
export const ticketStatusLabels: Record<string, string> = { received: "New", in_progress: "In progress", waiting_customer: "Waiting for customer", resolved: "Resolved", closed: "Closed" };
export const kycLabels: Record<string, string> = { not_started: "Not started", draft: "Draft", self_declared: "Self-declared, waiting for review", approved: "Reviewed by Vermaak: approved", rejected: "Reviewed by Vermaak: not approved", more_information: "Vermaak asked for more information" };
/** Before and after values of an audited change, as short readable text. */
export function describeChange(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value !== "object") return String(value);
  return Object.entries(value as Record<string, unknown>)
    .filter(([key]) => !["organisation_id", "updated_by", "updated_at"].includes(key))
    .map(([key, item]) => `${key.replaceAll("_", " ")}: ${item === null || item === "" ? "none" : typeof item === "object" ? JSON.stringify(item) : String(item)}`)
    .join(" · ");
}
