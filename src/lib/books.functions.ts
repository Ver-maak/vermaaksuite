import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  accountSchema,
  booksScopeSchema,
  booksSettingsSchema,
  booksSetupSchema,
  customerSchema,
  invoiceSchema,
  receiptSchema,
  reverseSchema,
  taxRateSchema,
} from "./books";

const reportSchema = z.object({
  metrics: z.object({
    revenue: z.number(),
    expenses: z.number(),
    cash: z.number(),
    receivables: z.number(),
    payables: z.number(),
  }),
  trialBalance: z.array(
    z.object({
      accountId: z.string(),
      code: z.string(),
      name: z.string(),
      accountType: z.string(),
      debit: z.number(),
      credit: z.number(),
      balance: z.number(),
    }),
  ),
  ledger: z.array(
    z.object({
      id: z.string(),
      entryDate: z.string(),
      reference: z.string(),
      memo: z.string(),
      accountCode: z.string(),
      accountName: z.string(),
      debit: z.number(),
      credit: z.number(),
    }),
  ),
});
const getSchema = booksScopeSchema.extend({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export const getBooks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(getSchema)
  .handler(async ({ data, context }) => {
    const { organisationId: org, legalEntityId: entity } = data;
    // Books opens only when it is activated for the organisation, permitted and added by this member.
    const [permitted, open] = await Promise.all([
      context.supabase.rpc("has_role_permission", { org, permission: "books.view" }),
      context.supabase.rpc("app_is_open", { org, app: "books" }),
    ]);
    if (permitted.error || open.error) throw new Error("Unable to load Books. Please try again.");
    if (!permitted.data) throw new Error("You need Books view permission in this organisation.");
    if (!open.data)
      throw new Error(
        "Books is not open for you yet. Activate it for the organisation and add it to your workspace first.",
      );
    // Opens the next financial year when the current one has 60 days or less left.
    const ensured = await context.supabase.rpc("ensure_books_financial_years", {
      p_org: org,
      p_entity: entity,
    });
    if (ensured.error) throw new Error("Unable to load Books. Please try again.");
    const [
      settings,
      accounts,
      taxes,
      customers,
      invoices,
      lines,
      payments,
      years,
      periods,
      report,
      ...checks
    ] = await Promise.all([
      context.supabase
        .from("books_settings")
        .select("*")
        .eq("organisation_id", org)
        .eq("legal_entity_id", entity)
        .maybeSingle(),
      context.supabase
        .from("chart_of_accounts")
        .select("*")
        .eq("organisation_id", org)
        .eq("legal_entity_id", entity)
        .order("code")
        .limit(1000),
      context.supabase
        .from("books_tax_rates")
        .select("*")
        .eq("organisation_id", org)
        .eq("legal_entity_id", entity)
        .order("effective_from", { ascending: false })
        .limit(200),
      context.supabase
        .from("business_parties")
        .select("*")
        .eq("organisation_id", org)
        .order("name")
        .limit(1000),
      context.supabase
        .from("invoices")
        .select("*")
        .eq("organisation_id", org)
        .eq("legal_entity_id", entity)
        .order("created_at", { ascending: false })
        .limit(200),
      context.supabase
        .from("invoice_lines")
        .select("*")
        .eq("organisation_id", org)
        .eq("legal_entity_id", entity)
        .order("position")
        .limit(5000),
      context.supabase
        .from("payments")
        .select("*")
        .eq("organisation_id", org)
        .eq("legal_entity_id", entity)
        .order("created_at", { ascending: false })
        .limit(200),
      context.supabase
        .from("financial_years")
        .select("*")
        .eq("organisation_id", org)
        .eq("legal_entity_id", entity)
        .order("starts_on", { ascending: false })
        .limit(20),
      context.supabase
        .from("accounting_periods")
        .select("*")
        .eq("organisation_id", org)
        .eq("legal_entity_id", entity)
        .order("starts_on", { ascending: false })
        .limit(240),
      context.supabase.rpc("get_books_report", {
        p_org: org,
        p_entity: entity,
        p_from: data.from,
        p_to: data.to,
      }),
      ...(["books.manage", "books.post"] as const).map((permission) =>
        context.supabase.rpc("has_organisation_permission", { org, permission }),
      ),
    ]);
    const failure = [
      settings,
      accounts,
      taxes,
      customers,
      invoices,
      lines,
      payments,
      years,
      periods,
      report,
      ...checks,
    ].find((result) => result.error);
    if (failure) throw new Error("Unable to load Books. Please try again.");
    return {
      settings: settings.data,
      accounts: accounts.data ?? [],
      taxes: taxes.data ?? [],
      customers: customers.data ?? [],
      invoices: invoices.data ?? [],
      lines: lines.data ?? [],
      payments: payments.data ?? [],
      years: years.data ?? [],
      periods: periods.data ?? [],
      report: reportSchema.parse(report.data),
      canManage: checks[0]?.data === true,
      canPost: checks[1]?.data === true,
    };
  });

export const initialiseBooks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(booksSetupSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("initialise_books_for_year", {
      p_org: data.organisationId,
      p_entity: data.legalEntityId,
      p_start_month: data.startMonth,
    });
    if (result.error) throw new Error(result.error.message);
    return { success: true };
  });
export const openNextFinancialYear = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(booksScopeSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("open_next_financial_year", {
      p_org: data.organisationId,
      p_entity: data.legalEntityId,
    });
    if (result.error) throw new Error(result.error.message);
    return { id: result.data };
  });
export const saveBooksSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(booksSettingsSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("save_books_settings", {
      p_org: data.organisationId,
      p_entity: data.legalEntityId,
      p_payload: {
        invoicePrefix: data.invoicePrefix,
        paymentTermsDays: data.paymentTermsDays,
        taxRegistered: data.taxRegistered,
        taxRegistrationNumber: data.taxRegistrationNumber,
      },
    });
    if (result.error) throw new Error(result.error.message);
    return { success: true };
  });
export const createBooksAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(accountSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("create_books_account", {
      p_org: data.organisationId,
      p_entity: data.legalEntityId,
      p_payload: {
        code: data.code,
        name: data.name,
        accountType: data.accountType,
        parentId: data.parentId,
      },
    });
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });
export const saveTaxRate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(taxRateSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("save_books_tax_rate", {
      p_org: data.organisationId,
      p_entity: data.legalEntityId,
      p_payload: {
        code: data.code,
        name: data.name,
        rate: data.rate,
        effectiveFrom: data.effectiveFrom,
        effectiveTo: data.effectiveTo,
      },
    });
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });
export const saveCustomer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(customerSchema)
  .handler(async ({ data, context }) => {
    const payload = {
      name: data.name,
      kind: data.kind,
      email: data.email,
      telephone: data.telephone,
      taxId: data.taxId,
      billingAddress: data.billingAddress,
    };
    const result = data.id
      ? await context.supabase.rpc("save_business_party", {
          p_org: data.organisationId,
          p_id: data.id,
          p_payload: payload,
        })
      : await context.supabase.rpc("create_business_party", {
          p_org: data.organisationId,
          p_payload: payload,
        });
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });
export const saveInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(invoiceSchema)
  .handler(async ({ data, context }) => {
    const payload = {
      customerId: data.customerId,
      issueDate: data.issueDate,
      dueDate: data.dueDate,
      customerReference: data.customerReference,
      notes: data.notes,
      taxMode: data.taxMode,
      lines: data.lines,
      idempotencyKey: data.idempotencyKey ?? "",
    };
    const result = data.id
      ? await context.supabase.rpc("save_invoice", {
          p_org: data.organisationId,
          p_entity: data.legalEntityId,
          p_id: data.id,
          p_payload: payload,
        })
      : await context.supabase.rpc("create_invoice", {
          p_org: data.organisationId,
          p_entity: data.legalEntityId,
          p_payload: payload,
        });
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });
export const postInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(booksScopeSchema.extend({ invoiceId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("post_invoice", {
      p_org: data.organisationId,
      p_entity: data.legalEntityId,
      p_invoice: data.invoiceId,
    });
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });
export const recordReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(receiptSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("record_customer_receipt", {
      p_org: data.organisationId,
      p_entity: data.legalEntityId,
      p_invoice: data.invoiceId,
      p_payload: {
        amount: data.amount,
        paymentDate: data.paymentDate,
        depositAccountId: data.depositAccountId,
        reference: data.reference,
        idempotencyKey: data.idempotencyKey,
      },
    });
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });
export const reverseInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(reverseSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("reverse_invoice", {
      p_org: data.organisationId,
      p_entity: data.legalEntityId,
      p_invoice: data.invoiceId,
      p_reason: data.reason,
    });
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });
