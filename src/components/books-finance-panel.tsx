import type { BooksSearch } from "@/lib/books-nav";
import type { ListNav } from "./books-parties";
import { useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { financeOptions } from "@/lib/books-finance.queries";
import { booksFinanceAction } from "@/lib/books-finance.functions";
import { financeActionSchema, type FinanceAction } from "@/lib/books-finance";
import { readError } from "@/lib/form-errors";
import { PurchasesPanel } from "./purchases-panel";
import { BankingPanel } from "./banking-panel";
import { FinancialReports } from "./financial-reports";
import type { BooksData } from "./supplier-bill-editor";
export function BooksFinancePanel({
  section,
  organisationId,
  legalEntityId,
  currency,
  base,
  from,
  to,
  setFrom,
  setTo,
  view,
  record,
  onRecord,
  nav,
  setNav,
  location,
  onLocation,
}: {
  section: "purchases" | "banking" | "reports";
  organisationId: string;
  legalEntityId: string;
  currency: string;
  base: BooksData;
  from: string;
  to: string;
  setFrom: (v: string) => void;
  setTo: (v: string) => void;
  view: string;
  record: string;
  onRecord: (record: string) => void;
  nav: ListNav;
  setNav: (changes: Partial<ListNav>)=>void;
  location: BooksSearch;
  onLocation: (changes: Partial<BooksSearch>)=>void;
}) {
  const offset = nav.page * 50;
  const setOffset = (value:number)=>setNav({page: Math.floor(value/50)});
  const accountId = base.accounts.find(a=>a.id===location.account)?.id ?? base.accounts.find(a=>a.cash_equivalent)?.id ?? "";
  const setAccountId=(account:string)=>onLocation({account, statement:""});
  const statementId=location.statement ?? "";
  const setStatementId=(statement:string)=>onLocation({statement});
  const { data: finance } = useSuspenseQuery(
    financeOptions({
      organisationId,
      legalEntityId,
      from,
      to,
      offset,
      accountId: accountId || null,
      statementId: statementId || null,
    }),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const actionFn = useServerFn(booksFinanceAction);
  const client = useQueryClient();
  const refresh = () =>
    client.invalidateQueries({
      queryKey: ["organisation", organisationId, "books", legalEntityId],
    });
  async function execute(action: FinanceAction) {
    setBusy(true);
    setError("");
    try {
      const result = await actionFn({ data: financeActionSchema.parse(action) });
      await refresh();
      toast.success(
        action.action === "match"
          ? "Statement match updated"
          : action.action === "reconcile"
            ? "Statement reconciled"
            : "Books records saved",
      );
      return result;
    } catch (cause) {
      const failure = readError(cause, "Unable to save Books records");
      setError(
        [failure.message, ...Object.values(failure.fields)]
          .filter((text, index, all) => text && all.indexOf(text) === index)
          .join(" "),
      );
      throw cause;
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {error && (
        <p className="form-error mb-4" role="alert">
          {error}
        </p>
      )}
      {section === "purchases" && (
        <PurchasesPanel
          {...{
            organisationId,
            legalEntityId,
            currency,
            base,
            finance,
            execute,
            busy,
            offset,
            setOffset,
            refresh,
            view,
            record,
            onRecord,
            nav,
            setNav,
          }}
        />
      )}
      {section === "banking" && (
        <BankingPanel
          {...{
            organisationId,
            legalEntityId,
            currency,
            base,
            finance,
            execute,
            busy,
            accountId,
            setAccountId,
            statementId,
            setStatementId,
            from,
            to,
            setFrom,
            setTo,
          }}
        />
      )}
      {section === "reports" && (
        <FinancialReports
          {...{ organisationId, legalEntityId, currency, finance, base, from, to }}
          reportPage={view}
          onReport={(tab)=>onLocation({tab})}
          onDrill={(accountId, sinceStart) => onLocation({ section: "accounting", tab: "ledger", filter: accountId, q: "", page: "", record: "", ...(sinceStart ? { from: "2000-01-01" } : {}) })}
        />
      )}
    </>
  );
}
