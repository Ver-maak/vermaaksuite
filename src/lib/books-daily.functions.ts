import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import { booksScopeSchema } from "./books";
import {
  businessSchema,
  invoiceDetailSchema,
  invoiceDocumentSchema,
  invoiceListQuerySchema,
  invoiceListSchema,
  itemImportSchema,
  itemRowSchema,
  itemSchema,
  openingSchema,
  partyImportSchema,
  partyListQuerySchema,
  partyListSchema,
  partyProfileSchema,
  shareSchema,
} from "./books-daily";

const none = null as unknown as string;
const fail = (message: string | undefined, fallback: string) => new Error(message || fallback);

export const saveBooksBusiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(businessSchema)
  .handler(async ({ data, context }) => {
    const { organisationId, legalEntityId, ...payload } = data;
    const result = await context.supabase.rpc("save_books_business", { p_org: organisationId, p_entity: legalEntityId, p_payload: payload });
    if (result.error) throw fail(result.error.message, "Business details could not be saved.");
    return { success: true };
  });
export const archiveParty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ organisationId: z.string().uuid(), id: z.string().uuid(), archive: z.boolean() }))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("archive_business_party", { p_org: data.organisationId, p_id: data.id, p_archive: data.archive });
    if (result.error) throw fail(result.error.message, "This record could not be updated.");
    return { success: true };
  });
export const saveBooksItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(itemSchema)
  .handler(async ({ data, context }) => {
    const { organisationId, legalEntityId, id, ...payload } = data;
    const result = await context.supabase.rpc("save_books_item", { p_org: organisationId, p_entity: legalEntityId, p_id: id ?? none, p_payload: payload });
    if (result.error) throw fail(result.error.message, "This product or service could not be saved.");
    return result.data;
  });
/** Every product and service for the legal entity, read in pages so none are left out. */
export const listBooksItems = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(booksScopeSchema)
  .handler(async ({ data, context }) => {
    const rows: z.infer<typeof itemRowSchema>[] = [];
    for (let from = 0; ; ) {
      const page = await context.supabase
        .from("books_items")
        .select("id, name, description, kind, unit_price, income_account_id, tax_rate_id, archived_at")
        .eq("organisation_id", data.organisationId)
        .eq("legal_entity_id", data.legalEntityId)
        .order("name")
        .order("id")
        .range(from, from + 999);
      if (page.error) throw new Error("Products and services could not be loaded.");
      rows.push(...z.array(itemRowSchema).parse(page.data));
      if (!page.data.length) break;
      from += page.data.length;
    }
    return rows;
  });
export const listInvoices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(invoiceListQuerySchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("list_books_invoices", {
      p_org: data.organisationId, p_entity: data.legalEntityId, p_search: data.search, p_status: data.status,
      p_customer: data.customerId ?? none, p_sort: data.sort || "date", p_desc: data.desc, p_limit: data.pageSize, p_offset: data.page * data.pageSize,
    });
    if (result.error) throw new Error("Invoices could not be loaded. Please try again.");
    return invoiceListSchema.parse(result.data);
  });
export const listParties = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(partyListQuerySchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("list_business_parties", {
      p_org: data.organisationId, p_entity: data.legalEntityId, p_kind: data.kind, p_search: data.search, p_archived: data.archived,
      p_sort: data.sort || "name", p_desc: data.desc, p_limit: data.pageSize, p_offset: data.page * data.pageSize,
    });
    if (result.error) throw new Error("This list could not be loaded. Please try again.");
    return partyListSchema.parse(result.data);
  });
export const getPartyProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(booksScopeSchema.extend({ partyId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("get_party_profile", { p_org: data.organisationId, p_entity: data.legalEntityId, p_party: data.partyId });
    if (result.error) throw fail(result.error.message, "This profile could not be loaded.");
    return partyProfileSchema.parse(result.data);
  });
export const getInvoiceDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(booksScopeSchema.extend({ invoiceId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("get_invoice_detail", { p_org: data.organisationId, p_entity: data.legalEntityId, p_invoice: data.invoiceId });
    if (result.error) throw fail(result.error.message, "This invoice could not be loaded.");
    return invoiceDetailSchema.parse(result.data);
  });
/** Creates a secret customer link; the link is shown once and only its fingerprint is stored. */
export const createShareLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(shareSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("create_invoice_share_link", { p_org: data.organisationId, p_entity: data.legalEntityId, p_invoice: data.invoiceId, p_days: data.days });
    if (result.error || !result.data) throw fail(result.error?.message, "The link could not be created.");
    return { token: result.data };
  });
export const revokeShareLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(booksScopeSchema.extend({ linkId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("revoke_invoice_share_link", { p_org: data.organisationId, p_entity: data.legalEntityId, p_link: data.linkId });
    if (result.error) throw fail(result.error.message, "The link could not be switched off.");
    return { success: true };
  });
export const logInvoiceShared = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(booksScopeSchema.extend({ invoiceId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("log_invoice_shared", { p_org: data.organisationId, p_entity: data.legalEntityId, p_invoice: data.invoiceId });
    if (result.error) throw fail(result.error.message, "Sharing could not be recorded.");
    return { success: true };
  });
export const postOpeningBalances = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(openingSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("post_opening_balances", { p_org: data.organisationId, p_entity: data.legalEntityId, p_date: data.date, p_lines: data.lines, p_key: data.idempotencyKey });
    if (result.error) throw fail(result.error.message, "Opening balances could not be posted.");
    return { id: result.data };
  });
const importResult = z.object({ added: z.number(), skipped: z.number() });
export const importParties = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(partyImportSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("import_business_parties", { p_org: data.organisationId, p_kind: data.kind, p_rows: data.rows });
    if (result.error) throw fail(result.error.message, "The import failed. Nothing was added.");
    return importResult.parse(result.data);
  });
export const importItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(itemImportSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("import_books_items", { p_org: data.organisationId, p_entity: data.legalEntityId, p_rows: data.rows });
    if (result.error) throw fail(result.error.message, "The import failed. Nothing was added.");
    return importResult.parse(result.data);
  });
/**
 * Public: one finalised invoice for a customer holding its secret link.
 * The database returns nothing for an unknown, expired or revoked link.
 */
export const getSharedInvoice = createServerFn({ method: "GET" })
  .inputValidator(z.object({ token: z.string().regex(/^[0-9a-f]{64}$/) }))
  .handler(async ({ data }) => {
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    const url = process.env["SUPABASE_URL"];
    if (!key || !url) throw new Error("This invoice cannot be shown right now.");
    const client = createClient<Database>(url, key, {
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const headers = new Headers(init?.headers);
          if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
          headers.set("apikey", key);
          return fetch(input, { ...init, headers });
        },
      },
    });
    const result = await client.rpc("get_shared_invoice", { p_token: data.token });
    if (result.error) throw new Error("This invoice cannot be shown right now.");
    return result.data ? invoiceDocumentSchema.parse(result.data) : null;
  });
const ledgerSchema = z.object({
  total: z.number(),
  debit: z.number(),
  credit: z.number(),
  rows: z.array(z.object({ id: z.string(), entry_date: z.string(), reference: z.string(), memo: z.string(), source_type: z.string(), account_code: z.string(), account_name: z.string(), debit: z.number(), credit: z.number(), description: z.string() })),
});
export const ledgerQuerySchema = booksScopeSchema.extend({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  accountId: z.string().uuid().optional(),
  search: z.string().max(80).default(""),
  page: z.coerce.number().int().min(0).max(100_000).default(0),
  pageSize: z.coerce.number().int().min(1).max(1000).default(50),
});
/** Finalised ledger lines for a date range, paged so that no entry is left out. */
export const listLedger = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(ledgerQuerySchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("list_books_ledger", {
      p_org: data.organisationId, p_entity: data.legalEntityId, p_from: data.from, p_to: data.to,
      p_account: data.accountId ?? none, p_search: data.search, p_limit: data.pageSize, p_offset: data.page * data.pageSize,
    });
    if (result.error) throw new Error("The ledger could not be loaded. Please try again.");
    return ledgerSchema.parse(result.data);
  });
const purchasesQuerySchema = booksScopeSchema.extend({ kind: z.enum(["bills", "orders", "vouchers"]), search: z.string().max(80).default(""), status: z.string().max(20).default("all"), sort: z.string().max(20).default("date"), page: z.number().int().min(0).default(0), pageSize: z.number().int().min(1).max(1000).default(25) });
export const listPurchases = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator(purchasesQuerySchema).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc("list_books_purchases", { p_org: data.organisationId,p_entity: data.legalEntityId,p_kind: data.kind,p_search: data.search,p_status: data.status,p_sort: data.sort,p_limit: data.pageSize,p_offset: data.page * data.pageSize });
  if(result.error) throw new Error("This list could not be loaded. Please try again.");
  const parsed=z.object({ total:z.number(),rows:z.array(z.record(z.string(),z.unknown())) }).parse(result.data);
  return { total:parsed.total,rows:parsed.rows as Record<string, Json>[] };
});
