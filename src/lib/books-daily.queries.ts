import { queryOptions } from "@tanstack/react-query";
import type { z } from "zod";
import { getInvoiceDetail, getPartyProfile, listBooksItems, listInvoices, listParties } from "./books-daily.functions";
import type { invoiceListQuerySchema, partyListQuerySchema } from "./books-daily";

const root = (org: string, entity: string) => ["organisation", org, "books", entity] as const;
export const invoiceListOptions = (data: z.input<typeof invoiceListQuerySchema>) =>
  queryOptions({ queryKey: [...root(data.organisationId, data.legalEntityId), "invoices", data], queryFn: () => listInvoices({ data }), staleTime: 10_000 });
export const partyListOptions = (data: z.input<typeof partyListQuerySchema>) =>
  queryOptions({ queryKey: [...root(data.organisationId, data.legalEntityId), "parties", data], queryFn: () => listParties({ data }), staleTime: 10_000 });
export const itemsOptions = (organisationId: string, legalEntityId: string) =>
  queryOptions({ queryKey: [...root(organisationId, legalEntityId), "items"], queryFn: () => listBooksItems({ data: { organisationId, legalEntityId } }), staleTime: 20_000 });
export const invoiceDetailOptions = (organisationId: string, legalEntityId: string, invoiceId: string) =>
  queryOptions({ queryKey: [...root(organisationId, legalEntityId), "invoice", invoiceId], queryFn: () => getInvoiceDetail({ data: { organisationId, legalEntityId, invoiceId } }), staleTime: 5_000 });
export const partyProfileOptions = (organisationId: string, legalEntityId: string, partyId: string) =>
  queryOptions({ queryKey: [...root(organisationId, legalEntityId), "party", partyId], queryFn: () => getPartyProfile({ data: { organisationId, legalEntityId, partyId } }), staleTime: 10_000 });
import { listLedger, type ledgerQuerySchema } from "./books-daily.functions";
export const ledgerOptions = (data: z.input<typeof ledgerQuerySchema>) =>
  queryOptions({ queryKey: [...root(data.organisationId, data.legalEntityId), "ledger", data], queryFn: () => listLedger({ data }), staleTime: 10_000 });
