import { queryOptions } from "@tanstack/react-query";
import {
  getBooksFinance,
  getPartyStatement,
  type financeReadSchema,
} from "./books-finance.functions";
import type { z } from "zod";
export const financeOptions = (data: z.input<typeof financeReadSchema>) =>
  queryOptions({
    queryKey: ["organisation", data.organisationId, "books", data.legalEntityId, "finance", data],
    queryFn: () => getBooksFinance({ data }),
    staleTime: 10000,
  });
export const partyStatementOptions = (data: Parameters<typeof getPartyStatement>[0]["data"]) =>
  queryOptions({
    queryKey: [
      "organisation",
      data.organisationId,
      "books",
      data.legalEntityId,
      "partyStatement",
      data,
    ],
    queryFn: () => getPartyStatement({ data }),
    staleTime: 10000,
  });
