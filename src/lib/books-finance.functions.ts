import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { booksScopeSchema } from "./books";
import {
  billDetailSchema,
  financeActionSchema,
  financeDate,
  financeWorkspaceSchema,
  partyStatementSchema,
} from "./books-finance";
export const financeReadSchema = booksScopeSchema
  .extend({
    from: financeDate,
    to: financeDate,
    offset: z.number().int().nonnegative().default(0),
    accountId: z.string().uuid().nullable().default(null),
    statementId: z.string().uuid().nullable().default(null),
  })
  .refine((v) => v.from <= v.to, "Select a valid date range");
export const getBooksFinance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(financeReadSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("get_books_finance_workspace", {
      p_org: data.organisationId,
      p_entity: data.legalEntityId,
      p_from: data.from,
      p_to: data.to,
      p_offset: data.offset,
      ...(data.accountId ? { p_account: data.accountId } : {}),
      ...(data.statementId ? { p_statement: data.statementId } : {}),
    });
    if (result.error) throw new Error(result.error.message);
    return financeWorkspaceSchema.parse(result.data);
  });
export const getSupplierBillDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(booksScopeSchema.extend({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("get_supplier_bill_detail", {
      p_org: data.organisationId,
      p_entity: data.legalEntityId,
      p_bill: data.id,
    });
    if (result.error) throw new Error(result.error.message);
    const detail = billDetailSchema.parse(result.data);
    if (!detail.bill) throw new Error("Bill not found");
    return detail;
  });
export const getPartyStatement = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    booksScopeSchema
      .extend({
        from: financeDate,
        to: financeDate,
        partyId: z.string().uuid(),
        kind: z.enum(["customer", "supplier"]),
      })
      .refine((v) => v.from <= v.to, "Select a valid date range"),
  )
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("get_books_party_statement", {
      p_org: data.organisationId,
      p_entity: data.legalEntityId,
      p_party: data.partyId,
      p_kind: data.kind,
      p_from: data.from,
      p_to: data.to,
    });
    if (result.error) throw new Error(result.error.message);
    return partyStatementSchema.parse(result.data);
  });
export const booksFinanceAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(financeActionSchema)
  .handler(async ({ data, context }) => {
    const p_org = data.organisationId,
      p_entity = data.legalEntityId;
    let result;
    switch (data.action) {
      case "saveBill":
        result = data.id
          ? await context.supabase.rpc("save_supplier_bill", {
              p_org,
              p_entity,
              p_id: data.id,
              p_payload: data.payload,
            })
          : await context.supabase.rpc("create_supplier_bill", {
              p_org,
              p_entity,
              p_payload: data.payload,
            });
        break;
      case "saveOrder":
        result = await context.supabase.rpc("save_purchase_order", {
          p_org,
          p_entity,
          p_payload: data.payload,
        });
        break;
      case "postBill":
        result = await context.supabase.rpc("post_supplier_bill", {
          p_org,
          p_entity,
          p_bill: data.id,
        });
        break;
      case "approveOrder":
        result = await context.supabase.rpc("approve_purchase_order", {
          p_org,
          p_entity,
          p_order: data.id,
        });
        break;
      case "payBill":
        result = await context.supabase.rpc("record_supplier_payment", {
          p_org,
          p_entity,
          p_bill: data.id,
          p_payload: data.payload,
        });
        break;
      case "bankTransaction":
        result = await context.supabase.rpc("post_bank_transaction", {
          p_org,
          p_entity,
          p_payload: data.payload,
        });
        break;
      case "bankAccount":
        result = await context.supabase.rpc("create_books_bank_account", {
          p_org,
          p_entity,
          p_code: data.code,
          p_name: data.name,
        });
        break;
      case "importStatement":
        result = await context.supabase.rpc("import_bank_statement", {
          p_org,
          p_entity,
          p_payload: data.payload,
        });
        break;
      case "match":
        result = data.journalLineId
          ? await context.supabase.rpc("match_bank_statement_line", {
              p_org,
              p_entity,
              p_line: data.id,
              p_journal_line: data.journalLineId,
            })
          : await context.supabase.rpc("unmatch_bank_statement_line", {
              p_org,
              p_entity,
              p_line: data.id,
            });
        break;
      case "reconcile":
        result = await context.supabase.rpc("close_bank_reconciliation", {
          p_org,
          p_entity,
          p_statement: data.id,
        });
        break;
    }
    if (result.error) throw new Error(result.error.message);
    return { id: typeof result.data === "string" ? result.data : null };
  });
