import { queryOptions } from "@tanstack/react-query";
import { getBooks } from "./books.functions";

export const booksOptions = (
  organisationId: string,
  legalEntityId: string,
  from: string,
  to: string,
) =>
  queryOptions({
    queryKey: ["organisation", organisationId, "books", legalEntityId, from, to],
    queryFn: () => getBooks({ data: { organisationId, legalEntityId, from, to } }),
    staleTime: 10_000,
  });
