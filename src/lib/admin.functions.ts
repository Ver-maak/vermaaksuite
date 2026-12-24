import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { accessDecisionSchema, adminActions, adminViews, supportReplySchema, type StaffStatus } from "./admin";
import type { Row } from "./books-advanced";

const asRow = (value: Json | null): Row => (Array.isArray(value) ? { rows: value } : value !== null && typeof value === "object" ? value : {});
const none = null as unknown as string;

/** Whether the signed-in person is Vermaak staff, their role, and whether they used a second factor. */
export const getStaffStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<StaffStatus> => {
    const result = await context.supabase.rpc("staff_status");
    if (result.error) return { staff: false };
    const data = asRow(result.data);
    return data["staff"] === true
      ? { staff: true, role: String(data["role"] ?? ""), secondFactor: data["secondFactor"] === true, permissions: Array.isArray(data["permissions"]) ? data["permissions"].filter((item): item is string => typeof item === "string") : [] }
      : { staff: false };
  });
/** Staff reads. The database answers "Not found" to anyone without the staff permission. */
export const readAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ view: z.enum(adminViews), params: z.record(z.union([z.string(), z.number()])).default({}) }))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("admin_read", { p_view: data.view, p_payload: data.params });
    if (result.error) throw new Error(result.error.message || "Not found");
    return asRow(result.data);
  });
/** Staff actions. Each one is permission-checked and written to the staff audit log by the database. */
export const runAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ action: z.enum(adminActions), payload: z.record(z.unknown()) }))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("admin_action", { p_action: data.action, p_payload: data.payload as Json });
    if (result.error) throw new Error(result.error.message || "Not found");
    if (data.action === "user.password_reset") {
      const email = asRow(result.data)["email"];
      const url = process.env["SUPABASE_URL"];
      const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
      if (typeof email !== "string" || !url || !key) throw new Error("The reset email could not be requested.");
      const origin = getRequest().headers.get("origin") ?? "";
      const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
      const sent = await client.auth.resetPasswordForEmail(email, origin ? { redirectTo: `${origin}/reset-password` } : {});
      if (sent.error) throw new Error("The reset email could not be requested. Please try again in a few minutes.");
    }
    return { success: true };
  });
/** Read-only look at a customer's Books, only while an owner-approved grant is active; every look is logged. */
export const viewCustomerBooks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ organisationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("admin_view_books", { p_org: data.organisationId });
    if (result.error) throw new Error(result.error.message || "Not found");
    return asRow(result.data);
  });

/** What a member sees of Vermaak's side: announcements, support access, suspension and KYC review. */
export const getWorkspaceNotices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ organisationId: z.string().uuid().optional() }))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("get_workspace_notices", { p_org: data.organisationId ?? none });
    if (result.error) throw new Error("Notices could not be loaded.");
    return asRow(result.data);
  });
export const decideSupportAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(accessDecisionSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("decide_support_access", { p_grant: data.grantId, p_approve: data.approve, p_hours: data.hours });
    if (result.error) throw new Error(result.error.message || "This could not be saved.");
    return { success: true };
  });
export const getMySupportRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const result = await context.supabase.rpc("get_my_support_requests");
    if (result.error) throw new Error("Your requests could not be loaded.");
    return asRow(result.data);
  });
export const replySupportRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(supportReplySchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("reply_support_request", { p_request: data.requestId, p_body: data.body });
    if (result.error) throw new Error(result.error.message || "Your message could not be sent.");
    return { success: true };
  });
/** Records a failed action or screen error for the operations team; never includes form contents. */
export const logSystemEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ kind: z.enum(["client_error", "failed_action", "import_failure"]), organisationId: z.string().uuid().optional(), message: z.string().max(300), where: z.string().max(200) }))
  .handler(async ({ data, context }) => {
    await context.supabase.rpc("log_system_event", { p_kind: data.kind, p_org: data.organisationId ?? none, p_message: data.message, p_detail: { where: data.where } });
    return { success: true };
  });
