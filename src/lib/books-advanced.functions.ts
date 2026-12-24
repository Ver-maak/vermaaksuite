import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { advancedActions, advancedViews, type AdvancedAction, type Row } from "./books-advanced";

const scope = { organisationId: z.string().uuid(), legalEntityId: z.string().uuid() };
const actionKeys = Object.keys(advancedActions) as [AdvancedAction, ...AdvancedAction[]];
const asRow = (value: Json | null): Row => (Array.isArray(value) ? { rows: value } : value !== null && typeof value === "object" ? value : {});

/** Runs one Books action; the database function checks permission, period and amounts. */
export const runBooksAdvanced = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ ...scope, action: z.enum(actionKeys), payload: z.record(z.unknown()) }))
  .handler(async ({ data, context }) => {
    const name = advancedActions[data.action] as "books_reverse";
    const result = await context.supabase.rpc(name, { p_org: data.organisationId, p_entity: data.legalEntityId, p_payload: data.payload as Json });
    if (result.error) throw new Error(result.error.message || "This could not be completed. Please try again.");
    return asRow(result.data);
  });
/** Reads one of the Books pages added in Phase 4. */
export const readBooksAdvanced = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ ...scope, view: z.enum(advancedViews), params: z.record(z.union([z.string(), z.number()])).default({}) }))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("books_advanced", { p_org: data.organisationId, p_entity: data.legalEntityId, p_payload: { ...data.params, view: data.view } });
    if (result.error) throw new Error(result.error.message || "This page could not be loaded.");
    return asRow(result.data);
  });
/** The financial statements for one period, used to compare with the previous period. */
export const readFinancialReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ ...scope, from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("get_books_financial_reports", { p_org: data.organisationId, p_entity: data.legalEntityId, p_from: data.from, p_to: data.to });
    if (result.error) throw new Error(result.error.message || "The comparison could not be loaded.");
    return asRow(result.data);
  });
