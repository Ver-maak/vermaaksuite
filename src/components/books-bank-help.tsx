import { useState } from "react";
import { LoaderCircle, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/books";
import { rowsOf, text } from "@/lib/books-advanced";
import { ActionDialog, accountOptions, isMoney, useBooksAction, type Account, type Scope } from "./books-kit";

/** Fills in the closest posted entry for each unmatched statement line; the user still presses Match. */
export function SuggestMatches({ scope, statementId, disabled, onSuggest }: { scope: Scope; statementId: string; disabled: boolean; onSuggest: (choices: Record<string, string>) => void }) {
  const run = useBooksAction(scope);
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      disabled={disabled || busy}
      onClick={async () => {
        setBusy(true);
        try {
          const result = await run("suggestMatches", { statementId });
          const rows = rowsOf(result);
          const found = Object.fromEntries(rows.map((row) => [text(row, "lineId"), text(row, "journalLineId")]));
          onSuggest(found);
          const count = Object.keys(found).length;
          toast[count ? "success" : "info"](count ? `${count} likely ${count === 1 ? "match" : "matches"} filled in. Check each one, then press Match.` : "No likely matches were found within 7 days of each line.");
        } catch (cause) {
          toast.error(cause instanceof Error ? cause.message : "Suggestions could not be loaded");
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
      Suggest matches
    </Button>
  );
}
const schema = z.object({ lineId: z.string().uuid(), accountId: z.string().uuid({ message: "Choose what this money was for" }), description: z.string().trim().max(200, "Keep the description under 200 characters") });
/** Records a statement line that is not in Books yet, such as bank interest or a direct charge. */
export function CreateFromLine({ scope, line, accounts, currency, disabled }: { scope: Scope; line: { id: string; description: string; amount: number; transaction_date: string }; accounts: Account[]; currency: string; disabled: boolean }) {
  const run = useBooksAction(scope);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setOpen(true)}>
        <Plus />
        Create
      </Button>
      {open && (
        <ActionDialog
          title="Create a transaction from this line"
          description={`${line.transaction_date} · ${line.amount >= 0 ? "Money in" : "Money out"} of ${formatMoney(Math.abs(line.amount), currency)}. Use this for items not yet in Books, such as bank interest or charges. Customer and supplier payments belong on their invoice or bill.`}
          fields={[
            { name: "accountId", label: line.amount >= 0 ? "Where did it come from?" : "What was it for?", type: "select", options: accountOptions(accounts, (account) => !isMoney(account) && (!account.system_key || ["opening_balance_equity", "sales_revenue"].includes(account.system_key)), "Choose an account") },
            { name: "description", label: "Description" },
          ]}
          initial={{ lineId: line.id, accountId: "", description: line.description }}
          schema={schema}
          submitLabel="Continue"
          confirm={(values) => ({ title: "Create and match this transaction?", label: "Create transaction", rows: [{ label: "Date", value: line.transaction_date }, { label: "Description", value: String(values["description"]) }, { label: "Amount", value: formatMoney(Math.abs(line.amount), currency) }] })}
          onSubmit={async (valid) => { await run("createFromLine", valid); return "Transaction created and matched"; }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
