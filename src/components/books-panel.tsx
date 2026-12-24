import { useEffect, useState, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  BookOpen,
  Plus,
  Users,
  Landmark,
  ReceiptText,
  FileChartColumn,
  Settings2,
  LoaderCircle,
  ArrowUpRight,
  CircleCheck,
  WalletCards,
  ShieldCheck,
  CalendarPlus,
  HandCoins,
  Menu,
} from "lucide-react";
import type { accountTypes } from "@/lib/books";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { booksOptions } from "@/lib/books.queries";
import {
  createBooksAccount,
  initialiseBooks,
  openNextFinancialYear,
  saveBooksSettings,
  saveCustomer,
  saveTaxRate,
} from "@/lib/books.functions";
import {
  accountSchema,
  accountTypeLabels,
  booksSettingsSchema,
  customerSchema,
  addDays,
  financialYearRange,
  formatMoney,
  monthNames,
  taxRateSchema,
} from "@/lib/books";
import { InvoiceEditor, type InvoicePrefill } from "./invoice-editor";
import { InvoiceList } from "./books-invoices";
import { PartyList, type ListNav } from "./books-parties";
import { ItemList } from "./books-items";
import { Ledger, OpeningBalances } from "./books-accounting";
import { BusinessDetails, SetupGuide } from "./books-setup";
import { CardTables, Term } from "./books-list";
import { booksSections, resolveBooksNav, setupSteps, type BooksSection } from "@/lib/books-daily";
import { itemsOptions } from "@/lib/books-daily.queries";
import { saveBooksBusiness } from "@/lib/books-daily.functions";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { BooksFinancePanel } from "./books-finance-panel";
import { CreditsPage } from "./books-credits";
import { ApprovalsPage, ManualJournalsPage, PeriodsPage } from "./books-journals";
import { BudgetsPage, ExpensesPage, JournalDetail, QuotationsPage, TagReportPage, RecurringPage, RemindersPage, TaxPage } from "./books-extras";
import { useBooksAction } from "./books-kit";
import { BooksZone, useBooksToday } from "./books-zone";
import { PostingConfirm } from "./posting-confirm";
import { useFormErrors } from "@/hooks/use-form-errors";
import type { Tables } from "@/integrations/supabase/types";
import type { BooksSearch } from "@/lib/books-nav";

type Go = (section: BooksSection, tab?: string, extra?: Partial<BooksSearch>) => void;
export function BooksPanel({
  organisationId,
  organisationName,
  timeZone,
  entities,
  nav,
}: {
  organisationId: string;
  organisationName: string;
  timeZone: string;
  entities: Tables<"legal_entities">[];
  nav: BooksSearch;
}) {
  const navigate = useNavigate();
  const legalEntityId = entities.find((entity) => entity.id === nav.entity)?.id ?? entities[0]?.id ?? "";
  /** Changes the Books address; empty values are removed so links stay short. */
  const setNav = (changes: Partial<BooksSearch>, replace = false) => {
    const next: BooksSearch = {};
    for (const [key, value] of Object.entries({ ...nav, ...changes })) if (value) next[key as keyof BooksSearch] = value;
    void navigate({ to: "/books", search: next, replace });
  };
  const go: Go = (section, tab, extra) =>
    setNav({ section: section === "overview" ? "" : section, tab: tab ?? "", record: "", action: "", q: "", sort: "", filter: "", page: "", ...extra });
  if (!entities.length)
    return (
      <div className="empty-state">
        <BookOpen />
        <h3>Add a legal entity first</h3>
        <p>Books keeps accounting records separate for each legal entity.</p>
      </div>
    );
  return (
    <BooksZone.Provider value={timeZone}>
    <div className="books-shell">
      <div className="books-context">
        <span>
          LEGAL ENTITY
          <select
            aria-label="Books legal entity"
            value={legalEntityId}
            onChange={(event) => setNav({ entity: event.target.value, record: "", page: "" })}
          >
            {entities.map((entity) => (
              <option key={entity.id} value={entity.id}>
                {entity.name} · {entity.functional_currency}
              </option>
            ))}
          </select>
        </span>
        <span className="neutral-tag">{organisationName}</span>
      </div>
      <BooksEntity
        key={legalEntityId}
        organisationId={organisationId}
        legalEntityId={legalEntityId}
        nav={nav}
        setNav={setNav}
        go={go}
        entityName={entities.find((entity) => entity.id === legalEntityId)?.name ?? organisationName}
        currency={
          entities.find((entity) => entity.id === legalEntityId)?.functional_currency ?? "UGX"
        }
      />
    </div>
    </BooksZone.Provider>
  );
}
function BooksEntity({
  organisationId,
  legalEntityId,
  currency,
  nav,
  setNav,
  go,
  entityName,
}: {
  organisationId: string;
  legalEntityId: string;
  currency: string;
  nav: BooksSearch;
  setNav: (changes: Partial<BooksSearch>, replace?: boolean) => void;
  go: Go;
  entityName: string;
}) {
  const today = useBooksToday();
  const fe = useFormErrors();
  const year = today.slice(0, 4);
  const defaultRange = financialYearRange(today, 1);
  const validDate = (v: string | undefined) => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)));
  const from = validDate(nav.from) ? nav.from! : defaultRange.from;
  const to = validDate(nav.to) && nav.to! >= from ? nav.to! : defaultRange.to;
  const setFrom = (from: string) => setNav({ from, page: "" });
  const setTo = (to: string) => setNav({ to, page: "" });
  const { data } = useSuspenseQuery(booksOptions(organisationId, legalEntityId, from, to));
  const startMonth = data.settings?.financial_year_start_month ?? 1;
  useEffect(() => {
    if (startMonth !== 1 && !nav.from && !nav.to) {
      const range = financialYearRange(today, startMonth);
      setNav({ from:range.from, to:range.to }, true);
    }
  }, [startMonth, today, nav.from, nav.to]);
  const [setupMonth, setSetupMonth] = useState(1);
  const [yearConfirm, setYearConfirm] = useState(false);
  const [prefill, setPrefill] = useState<InvoicePrefill | undefined>();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<"customer" | "account" | "tax" | "settings" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [customer, setCustomer] = useState({
    name: "",
    email: "",
    telephone: "",
    taxId: "",
    billingAddress: "",
  });
  const [account, setAccount] = useState({
    code: "",
    name: "",
    accountType: "asset" as (typeof accountTypes)[number],
    parentId: "",
  });
  const [tax, setTax] = useState({
    code: "",
    name: "",
    rate: 18,
    effectiveFrom: today,
    effectiveTo: "",
  });
  const [settings, setSettings] = useState({
    invoicePrefix: data.settings?.invoice_prefix ?? "INV-",
    paymentTermsDays: data.settings?.payment_terms_days ?? 30,
    taxRegistered: data.settings?.tax_registered ?? false,
    taxRegistrationNumber: data.settings?.tax_registration_number ?? "",
  });
  const queryClient = useQueryClient();
  const setup = useServerFn(initialiseBooks);
  const openYear = useServerFn(openNextFinancialYear);
  const addCustomer = useServerFn(saveCustomer);
  const addAccount = useServerFn(createBooksAccount);
  const addTax = useServerFn(saveTaxRate);
  const saveSettings = useServerFn(saveBooksSettings);
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: ["organisation", organisationId, "books", legalEntityId],
    });
  const saveBusiness = useServerFn(saveBooksBusiness);
  const openInvoice = (id: string) => go("sales", "invoices", { record: id });
  const runAdvanced = useBooksAction({ organisationId, legalEntityId });
  const [entry, setEntry] = useState<{ journalId?: string; lineId?: string } | null>(null);
  const ranRecurring = useRef("");
  const canRunRecurring = Boolean(data.settings) && data.canManage;
  useEffect(() => {
    if (!canRunRecurring || ranRecurring.current === legalEntityId) return;
    ranRecurring.current = legalEntityId;
    runAdvanced("runRecurring", {})
      .then((result) => {
        const made = Number(result["created"] ?? 0);
        if (made > 0) toast.info(`${made} repeating ${made === 1 ? "draft was" : "drafts were"} created. Review and finalise them.`);
      })
      .catch(() => undefined);
  }, [canRunRecurring, legalEntityId]);
  function openDialog(value: typeof dialog) {
    setError("");
    fe.clear();
    if (value === "settings")
      setSettings({
        invoicePrefix: data.settings?.invoice_prefix ?? "INV-",
        paymentTermsDays: data.settings?.payment_terms_days ?? 30,
        taxRegistered: data.settings?.tax_registered ?? false,
        taxRegistrationNumber: data.settings?.tax_registration_number ?? "",
      });
    setDialog(value);
  }
  async function initialise() {
    setBusy(true);
    setError("");
    try {
      await setup({ data: { organisationId, legalEntityId, startMonth: setupMonth } });
      await refresh();
      toast.success("Books is ready. Follow the setup guide to finish.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to set up Books");
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const run =
      dialog === "customer"
        ? (() => {
            const valid = fe.check(customerSchema, { organisationId, ...customer });
            return valid && (() => addCustomer({ data: valid }));
          })()
        : dialog === "account"
          ? (() => {
              const valid = fe.check(accountSchema, { organisationId, legalEntityId, ...account });
              return valid && (() => addAccount({ data: valid }));
            })()
          : dialog === "tax"
            ? (() => {
                const valid = fe.check(taxRateSchema, { organisationId, legalEntityId, ...tax });
                return valid && (() => addTax({ data: valid }));
              })()
            : (() => {
                const valid = fe.check(booksSettingsSchema, {
                  organisationId,
                  legalEntityId,
                  ...settings,
                });
                return valid && (() => saveSettings({ data: valid }));
              })();
    if (!run) return;
    setBusy(true);
    try {
      await run();
      toast.success(
        dialog === "customer"
          ? "Customer added to the shared directory"
          : dialog === "account"
            ? "Account added"
            : dialog === "tax"
              ? "Tax rate added"
              : "Books settings saved",
      );
      setDialog(null);
      await refresh();
    } catch (cause) {
      fe.fail(cause, "Unable to save");
    } finally {
      setBusy(false);
    }
  }
  async function openNextYear() {
    setBusy(true);
    try {
      await openYear({ data: { organisationId, legalEntityId } });
      await refresh();
      toast.success("Next financial year opened with 12 monthly periods");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Unable to open the next year");
    } finally {
      setBusy(false);
      setYearConfirm(false);
    }
  }
  const { section, tab: sub } = resolveBooksNav(nav);
  const scope = { organisationId, legalEntityId };
  const items = useQuery({ ...itemsOptions(organisationId, legalEntityId), enabled: section === "sales" });
  if (!data.settings)
    return (
      <section className="books-setup">
        <BookOpen />
        <span className="eyebrow">LEGAL ENTITY ACCOUNTING</span>
        <h2>Set up Books for this legal entity</h2>
        <p>
          This creates a ready-made list of accounts, your financial year with twelve monthly
          periods and invoice settings. VAT stays off until you switch it on. A short guide then
          takes you through the rest.
        </p>
        <div className="books-setup-notes">
          <span>
            <CircleCheck />
            Every entry is checked to balance
          </span>
          <span>
            <CircleCheck />
            UGX and the entity’s functional currency
          </span>
          <span>
            <ShieldCheck />
            No EFRIS integration is configured or implied
          </span>
        </div>
        {data.canManage && (
          <label className="books-setup-month">
            Financial year starts in
            <select
              aria-label="Financial year start month"
              value={setupMonth}
              onChange={(event) => setSetupMonth(Number(event.target.value))}
            >
              {monthNames.map((name, index) => (
                <option key={name} value={index + 1}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {data.canManage ? (
          <Button disabled={busy} onClick={initialise}>
            {busy ? <LoaderCircle className="animate-spin" /> : <Plus />}Set up Books
          </Button>
        ) : (
          <p className="form-error">Books management permission is required for setup.</p>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </section>
    );
  const listNav: ListNav = {
    q: nav.q ?? "",
    sort: nav.sort ?? "",
    filter: nav.filter ?? "",
    record: nav.record ?? "",
    page: Math.max(0, Number(nav.page ?? 0) || 0),
  };
  const setListNav = (changes: Partial<ListNav>) => {
    const next: Partial<BooksSearch> = {};
    if (changes.q !== undefined) next.q = changes.q;
    if (changes.sort !== undefined) next.sort = changes.sort;
    if (changes.filter !== undefined) next.filter = changes.filter;
    if (changes.record !== undefined) next.record = changes.record;
    if (changes.page !== undefined) next.page = changes.page ? String(changes.page) : "";
    setNav(next, changes.q !== undefined);
  };
  const latestYear = [...data.years].sort((a, b) => b.ends_on.localeCompare(a.ends_on))[0];
  const nextYearOpen = data.years.some((item) => item.starts_on > today);
  const moneyAccounts = data.accounts.filter((account) => account.active && account.cash_equivalent);
  const importContext = { accounts: data.accounts, taxes: data.taxes };
  const steps = setupSteps({
    businessName: data.settings.business_name,
    hasLogo: Boolean(data.settings.logo_data),
    yearCount: data.years.length,
    vatOn: data.settings.tax_registered,
    moneyAccounts: moneyAccounts.length,
    openingPosted: data.openingPosted,
    openingSkipped: data.settings.opening_skipped,
    customers: data.customers.filter((party) => ["customer", "both"].includes(party.kind)).length,
    invoices: data.issuedInvoices,
  });
  const setupDone = steps.every((step) => step.done);
  const current = booksSections.find((item) => item.key === section) ?? booksSections[0];
  const heading: Record<string, [string, string]> = {
    overview: ["Overview", "Where your money stands, from finalised entries only."],
    "sales/invoices": ["Invoices", "Bill your customers and record what they pay."],
    "sales/customers": ["Customers", "The people and businesses you invoice."],
    "sales/items": ["Products & services", "Save what you sell once and reuse it on invoices."],
    "sales/quotes": ["Quotations", "Send a price first, then turn it into an invoice."],
    "sales/credits": ["Credits & payments", "Credit notes, advances, refunds and payments received."],
    "sales/reminders": ["Payment reminders", "Overdue invoices and the reminders you have sent."],
    "accounting/journals": ["Manual journals", "Adjustments entered directly by an accountant."],
    "accounting/approvals": ["Approvals", "Limits above which bills, payments and journals need approval."],
    "accounting/periods": ["Close months", "Stop new entries being dated in a finished month."],
    "accounting/tax": ["VAT & withholding tax", "A summary for your tax return, from finalised entries."],
    "accounting/budgets": ["Budgets", "Plan income and costs for the year and compare with what happened."],
    "accounting/tags": ["Branches & projects", "Income and costs for the entries you have tagged."],
    "accounting/recurring": ["Repeating invoices & bills", "Drafts created for you on a schedule."],
    purchases: ["Purchases", "Supplier bills, orders and the payments you make."],
    banking: ["Banking", "Bank, cash and mobile money accounts, transfers and statement checks."],
    "accounting/accounts": ["Chart of accounts", "The categories your money is sorted into."],
    "accounting/ledger": ["Ledger", "Every finalised entry, line by line."],
    "accounting/opening": ["Opening balances", "What the business had when you started using Books."],
    reports: ["Reports", "Profit and loss, balance sheet, cash flow and who owes what."],
    "settings/business": ["Business details", "Shown on your invoices and receipts."],
    "settings/documents": ["Invoices & tax", "Invoice numbering, payment terms and VAT."],
    "settings/years": ["Financial years", "Your accounting years and monthly periods."],
  };
  const [title, lead] = heading[sub && section !== "purchases" ? `${section}/${sub}` : section] ?? ["Books", ""];
  const sectionLinks = (onPick?: () => void) =>
    booksSections.map((item) => (
      <Button
        variant="ghost"
        key={item.key}
        aria-current={section === item.key ? "page" : undefined}
        className={section === item.key ? "active" : ""}
        onClick={() => {
          go(item.key);
          onPick?.();
        }}
      >
        {item.label}
      </Button>
    ));
  return (
    <>
      <nav className="books-tabs books-sections" aria-label="Books sections">
        {sectionLinks()}
      </nav>
      <div className="books-mobile-nav">
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="outline">
              <Menu />
              {current.label}
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="books-drawer">
            <SheetTitle>Books</SheetTitle>
            <SheetDescription>Choose a section</SheetDescription>
            <nav aria-label="Books sections menu">{sectionLinks(() => setMenuOpen(false))}</nav>
          </SheetContent>
        </Sheet>
      </div>
      {current.tabs.length > 0 && (
        <div className="segment-group books-subtabs" role="tablist" aria-label={`${current.label} pages`}>
          {current.tabs.map(([key, label]) => (
            <Button
              key={key}
              variant="ghost"
              role="tab"
              aria-selected={sub === key}
              className={sub === key ? "selected" : ""}
              onClick={() => go(section, key)}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
      <div className="books-section-heading">
        <div>
          <h2>{title in { "Chart of accounts": 1, Ledger: 1, "Opening balances": 1 } ? <Term name={title} /> : title}</h2>
          <p>{lead}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {section === "accounting" && sub === "accounts" && data.canManage && (
            <Button onClick={() => openDialog("account")}>
              <Plus />
              Add account
            </Button>
          )}
          {section === "settings" && sub === "documents" && data.canManage && (
            <>
              <Button variant="outline" onClick={() => openDialog("tax")}>
                <Plus />
                Add tax rate
              </Button>
              <Button onClick={() => openDialog("settings")}>
                <Settings2 />
                Edit settings
              </Button>
            </>
          )}
          {section === "overview" && data.canManage && (
            <Button onClick={() => openInvoice("new")}>
              <Plus />
              New invoice
            </Button>
          )}
        </div>
      </div>
      {section === "overview" && (
        <>
          {!data.settings.setup_dismissed && !setupDone && (
            <SetupGuide
              steps={steps}
              canManage={data.canManage}
              onDismiss={async () => {
                try {
                  await saveBusiness({ data: { ...scope, setupDismissed: true } });
                  await refresh();
                } catch {
                  toast.error("The setup guide could not be hidden");
                }
              }}
              onGo={(key) => {
                if (key === "business") go("settings", "business");
                else if (key === "year") go("settings", "years");
                else if (key === "vat") go("settings", "documents");
                else if (key === "money") go("banking");
                else if (key === "opening") go("accounting", "opening");
                else if (key === "customer") go("sales", "customers");
                else openInvoice("new");
              }}
            />
          )}
          <div className="books-metrics">
            {[
              { label: "Income", value: data.report.metrics.revenue, icon: ArrowUpRight, detail: `${from} to ${to}` },
              { label: "Costs", value: data.report.metrics.expenses, icon: FileChartColumn, detail: `${from} to ${to}` },
              { label: "Cash and bank", value: data.report.metrics.cash, icon: Landmark, detail: `Balance on ${to}` },
              { label: "Owed to you", value: data.report.metrics.receivables, icon: WalletCards, detail: `Unpaid invoices on ${to}` },
              { label: "You owe", value: data.report.metrics.payables, icon: HandCoins, detail: `Unpaid bills on ${to}` },
            ].map(({ label, value, icon: Icon, detail }) => (
              <article className="books-metric" key={label}>
                <span>
                  <Term name={label}>{label}</Term>
                  <Icon />
                </span>
                <strong>{formatMoney(value, currency)}</strong>
                <small>{detail}</small>
              </article>
            ))}
          </div>
          <div className="books-overview-grid">
            <section>
              <div className="section-title">
                <h2>Waiting to be paid</h2>
                <Button variant="link" onClick={() => go("sales", "invoices", { filter: "outstanding" })}>
                  View all
                  <ArrowUpRight />
                </Button>
              </div>
              <InvoiceList scope={scope} currency={currency} canManage={false} nav={listNav} setNav={setListNav} onOpen={openInvoice} compact />
            </section>
            <section className="books-control-card">
              <ShieldCheck />
              <h3>Your records are protected</h3>
              <p>
                Finalised entries cannot be edited or deleted. A mistake is corrected by cancelling
                the document, which adds a reversing entry.
              </p>
              <div>
                <span>Open months</span>
                <strong>{data.periods.filter((period) => period.status === "open").length}</strong>
              </div>
              <div>
                <span>Accounts in use</span>
                <strong>{data.accounts.filter((account) => account.active).length}</strong>
              </div>
              <div>
                <span>VAT</span>
                <strong>{data.settings.tax_registered ? "On" : "Off"}</strong>
              </div>
            </section>
          </div>
        </>
      )}
      {section === "sales" && sub === "invoices" && (
        <InvoiceList scope={scope} currency={currency} canManage={data.canManage} nav={listNav} setNav={setListNav} onOpen={openInvoice} />
      )}
      {section === "sales" && sub === "customers" && (
        <PartyList
          scope={scope}
          kind="customer"
          currency={currency}
          startMonth={startMonth}
          canManage={data.canManage}
          nav={listNav}
          setNav={setListNav}
          onOpenDocument={openInvoice}
          context={importContext}
        />
      )}
      {section === "sales" && sub === "items" && (
        <ItemList scope={scope} currency={currency} canManage={data.canManage} accounts={data.accounts} taxes={data.taxes} nav={listNav} setNav={setListNav} />
      )}
      {section === "purchases" && sub === "suppliers" && (
        <PartyList
          scope={scope}
          kind="supplier"
          currency={currency}
          startMonth={startMonth}
          canManage={data.canManage}
          nav={listNav}
          setNav={setListNav}
          onOpenDocument={(id) => go("purchases", "bills", { record: id })}
          context={importContext}
        />
      )}
      {section === "sales" && sub === "quotes" && (
        <QuotationsPage scope={scope} currency={currency} accounts={data.accounts} parties={data.customers} taxes={data.taxes} vatOn={data.settings.tax_registered} business={{ name: data.settings.business_name, address: data.settings.business_address, phone: data.settings.business_phone, email: data.settings.business_email, tin: data.settings.business_tin, vatNumber: data.settings.tax_registered ? data.settings.tax_registration_number : "", paymentInstructions: data.settings.payment_instructions, logo: data.settings.logo_data }} canManage={data.canManage} today={today} onOpenInvoice={openInvoice} />
      )}
      {(section === "sales" || section === "purchases") && sub === "credits" && (
        <CreditsPage key={section} scope={scope} side={section === "sales" ? "customer" : "supplier"} currency={currency} accounts={data.accounts} parties={data.customers} taxes={data.taxes} vatOn={data.settings.tax_registered} canPost={data.canPost} today={today} />
      )}
      {section === "sales" && sub === "reminders" && <RemindersPage scope={scope} businessName={data.settings.business_name} canManage={data.canManage} onOpenInvoice={openInvoice} />}
      {section === "purchases" && sub === "expenses" && <ExpensesPage scope={scope} currency={currency} accounts={data.accounts} parties={data.customers} canManage={data.canManage} canPost={data.canPost} today={today} />}
      {section === "accounting" && sub === "journals" && <ManualJournalsPage scope={scope} currency={currency} accounts={data.accounts} canManage={data.canManage} canPost={data.canPost} today={today} />}
      {section === "accounting" && sub === "approvals" && <ApprovalsPage scope={scope} currency={currency} canManage={data.canManage} />}
      {section === "accounting" && sub === "periods" && <PeriodsPage scope={scope} today={today} />}
      {section === "accounting" && sub === "tax" && (
        <>
          <div className="report-filters">
            <label>
              From
              <Input aria-label="Tax from date" type="date" value={from} max={to} onChange={(event) => event.target.value && setFrom(event.target.value)} />
            </label>
            <label>
              To
              <Input aria-label="Tax to date" type="date" value={to} min={from} onChange={(event) => event.target.value && setTo(event.target.value)} />
            </label>
          </div>
          <TaxPage scope={scope} currency={currency} from={from} to={to} canPost={data.canPost} today={today} />
        </>
      )}
      {section === "accounting" && sub === "budgets" && <BudgetsPage scope={scope} currency={currency} years={data.years} canManage={data.canManage} />}
      {section === "accounting" && sub === "tags" && <TagReportPage scope={scope} currency={currency} from={from} to={to} />}
      {section === "accounting" && sub === "recurring" && <RecurringPage scope={scope} currency={currency} canManage={data.canManage} today={today} />}
      {entry && (
        <JournalDetail
          scope={scope}
          currency={currency}
          lookup={entry}
          canManage={data.canManage}
          onClose={() => setEntry(null)}
          onOpenSource={(type, id) => {
            setEntry(null);
            if (type === "supplier_bill") go("purchases", "bills", { record: id });
            else openInvoice(id);
          }}
        />
      )}
      {((section === "purchases" && !["suppliers", "expenses", "credits"].includes(sub)) || section === "banking") && (
        <CardTables>
          <BooksFinancePanel
            key={section}
            section={section}
            organisationId={organisationId}
            legalEntityId={legalEntityId}
            currency={currency}
            base={data}
            from={from}
            to={to}
            setFrom={setFrom}
            setTo={setTo}
            view={sub}
            record={nav.record ?? ""}
            onRecord={(record) => setNav({ record })}
            nav={listNav}
            setNav={setListNav}
            location={nav}
            onLocation={setNav}
          />
        </CardTables>
      )}
      {section === "accounting" && sub === "accounts" && (
        <CardTables>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Account</th>
                  <th>Group</th>
                  <th>Kind</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.accounts.map((item) => (
                  <tr key={item.id}>
                    <td>{item.code}</td>
                    <td>{item.name}</td>
                    <td>{accountTypeLabels[item.account_type as keyof typeof accountTypeLabels]}</td>
                    <td>{item.system_key ? "Built in" : "Added by you"}</td>
                    <td>
                      <span className="neutral-tag">{item.active ? "Active" : "Archived"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardTables>
      )}
      {section === "accounting" && sub === "ledger" && (
        <Ledger scope={scope} currency={currency} accounts={data.accounts} from={from} to={to} setFrom={setFrom} setTo={setTo} nav={listNav} setNav={setListNav} onOpen={(lineId) => setEntry({ lineId })} />
      )}
      {section === "accounting" && sub === "opening" && (
        <>
          {!data.openingPosted && data.canManage && (
            <div className="opening-choice">
              <p>{data.settings.opening_skipped ? "You chose to start with no opening balances. You can still enter them below if that changes." : "Is this a brand-new business with nothing to bring in? You can skip this step."}</p>
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    await runAdvanced("skipOpening", { skip: !data.settings?.opening_skipped });
                    toast.success(data.settings?.opening_skipped ? "Opening balances step is open again" : "Marked as starting with no opening balances");
                  } catch (cause) {
                    toast.error(cause instanceof Error ? cause.message : "This could not be saved");
                  }
                }}
              >
                {data.settings.opening_skipped ? "I do have opening balances" : "Start with no opening balances"}
              </Button>
            </div>
          )}
        <OpeningBalances scope={scope} currency={currency} context={importContext} posted={data.openingPosted} canPost={data.canPost} onDone={refresh} />
        </>
      )}
      {section === "reports" && (
        <CardTables>
          <div className="report-filters">
            <label>
              From
              <Input aria-label="Report from date" type="date" value={from} max={to} onChange={(event) => event.target.value && setFrom(event.target.value)} />
            </label>
            <label>
              To
              <Input aria-label="Report to date" type="date" value={to} min={from} onChange={(event) => event.target.value && setTo(event.target.value)} />
            </label>
          </div>
          <BooksFinancePanel
            section="reports"
            organisationId={organisationId}
            legalEntityId={legalEntityId}
            currency={currency}
            base={data}
            from={from}
            to={to}
            setFrom={setFrom}
            setTo={setTo}
            view={nav.tab ?? "income"}
            record=""
            onRecord={() => undefined}
            nav={listNav}
            setNav={setListNav}
            location={nav}
            onLocation={setNav}
          />
          <section className="report-section">
            <div className="section-title">
              <h2><Term name="Trial balance" /></h2>
              <span className="neutral-tag">Finalised entries</span>
            </div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ACCOUNT</th>
                    <th>DEBIT</th>
                    <th>CREDIT</th>
                    <th>NET BALANCE</th>
                  </tr>
                </thead>
                <tbody>
                  {data.report.trialBalance.map((row) => (
                    <tr key={row.accountId}>
                      <td>
                        {row.code} · {row.name}
                        <small className="table-secondary">
                          {accountTypeLabels[row.accountType as keyof typeof accountTypeLabels]}
                        </small>
                      </td>
                      <td>{formatMoney(row.debit, currency)}</td>
                      <td>{formatMoney(row.credit, currency)}</td>
                      <td>{formatMoney(row.balance, currency)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Total</td>
                    <td>
                      {formatMoney(
                        data.report.trialBalance.reduce((sum, row) => sum + row.debit, 0),
                        currency,
                      )}
                    </td>
                    <td>
                      {formatMoney(
                        data.report.trialBalance.reduce((sum, row) => sum + row.credit, 0),
                        currency,
                      )}
                    </td>
                    <td>
                      {formatMoney(
                        data.report.trialBalance.reduce((sum, row) => sum + row.balance, 0),
                        currency,
                      )}
                    </td>
                  </tr>
                </tfoot>
              </table>
              {!data.report.trialBalance.length && (
                <div className="empty-state">
                  <FileChartColumn />
                  <h3>No posted entries in this period</h3>
                  <p>Post an invoice or receipt to create the first ledger entries.</p>
                </div>
              )}
            </div>
          </section>
        </CardTables>
      )}
      {section === "settings" && sub === "business" && (
        <BusinessDetails key={data.settings.updated_at} scope={scope} settings={data.settings} fallbackName={entityName} canManage={data.canManage} onSaved={refresh} />
      )}
      {section === "settings" && sub === "documents" && (
        <CardTables>
          <dl className="settings-list">
            <div>
              <dt>Invoice numbers start with</dt>
              <dd>{data.settings.invoice_prefix}</dd>
            </div>
            <div>
              <dt>Next invoice number</dt>
              <dd>
                {data.settings.invoice_prefix}
                {String(data.settings.next_invoice_number).padStart(5, "0")}
              </dd>
            </div>
            <div>
              <dt>Customers pay within</dt>
              <dd>{data.settings.payment_terms_days} days</dd>
            </div>
            <div>
              <dt>
                <Term name="VAT" />
              </dt>
              <dd>{data.settings.tax_registered ? `On · VAT No ${data.settings.tax_registration_number}` : "Off"}</dd>
            </div>
            <div>
              <dt>Currency</dt>
              <dd>{currency}</dd>
            </div>
          </dl>
          <div className="section-note">
            <ShieldCheck size={15} />
            Tax rates below are used on invoice and bill lines. EFRIS is not connected.
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Rate</th>
                  <th>From</th>
                  <th>Until</th>
                </tr>
              </thead>
              <tbody>
                {data.taxes.map((item) => (
                  <tr key={item.id}>
                    <td>{item.code}</td>
                    <td>{item.name}</td>
                    <td>{item.rate}%</td>
                    <td>{item.effective_from}</td>
                    <td>{item.effective_to ?? "No end date"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardTables>
      )}
      {section === "settings" && sub === "years" && (
        <section>
          <div className="section-title">
            <h2>Financial year starts in {monthNames[startMonth - 1] ?? "January"}</h2>
            {data.canManage && latestYear && (
              <Button
                variant="outline"
                disabled={busy || nextYearOpen}
                title={nextYearOpen ? "The next financial year is already open" : undefined}
                onClick={() => setYearConfirm(true)}
              >
                <CalendarPlus />
                Open next year
              </Button>
            )}
          </div>
          {data.years.map((year) => (
            <div className="financial-year" key={year.id}>
              <strong>{year.name}</strong>
              <span>
                {year.starts_on} to {year.ends_on}
              </span>
              <span className="neutral-tag">{year.status === "open" ? "Open" : "Closed"}</span>
            </div>
          ))}
          <p className="section-note">
            {data.periods.filter((period) => period.status === "open").length} months are open.
            Nothing can be dated outside an open month. The next year opens by itself when the
            current one has 60 days or less left.
          </p>
        </section>
      )}
      {section === "sales" && nav.record && sub === "invoices" && (
        <InvoiceEditor
          key={nav.record}
          organisationId={organisationId}
          legalEntityId={legalEntityId}
          currency={currency}
          invoiceId={nav.record === "new" ? null : nav.record}
          data={data}
          items={items.data ?? []}
          prefill={nav.record === "new" ? prefill : undefined}
          onClose={() => {
            setPrefill(undefined);
            setNav({ record: "" });
          }}
          onDuplicate={(copy) => {
            setPrefill(copy);
            setNav({ record: "new" });
          }}
        />
      )}
      <PostingConfirm
        open={yearConfirm}
        title="Open the next financial year?"
        description="This adds the year and its 12 monthly periods. A financial year cannot be removed once opened."
        rows={
          latestYear
            ? [
                { label: "Starts on", value: addDays(latestYear.ends_on, 1) },
                { label: "Follows", value: `${latestYear.name} (ends ${latestYear.ends_on})` },
              ]
            : []
        }
        confirmLabel="Open year"
        busy={busy}
        onConfirm={() => void openNextYear()}
        onCancel={() => setYearConfirm(false)}
      />
      <Dialog
        open={dialog !== null}
        onOpenChange={(value) => {
          if (!value) setDialog(null);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {dialog === "customer"
              ? "Add a customer"
              : dialog === "account"
                ? "Add an account"
                : dialog === "tax"
                  ? "Add an effective-dated tax rate"
                  : "Edit Books settings"}
          </DialogTitle>
          <DialogDescription>
            {dialog === "customer"
              ? "This customer belongs to the organisation’s shared party directory."
              : dialog === "tax"
                ? "Historical invoice lines retain the rate used when they were saved."
                : dialog === "settings"
                  ? "Changes affect future documents; posted journals never change."
                  : "Custom accounts are available to this legal entity only."}
          </DialogDescription>
          <form className="platform-form" onSubmit={submit} noValidate>
            {dialog === "customer" && (
              <>
                <label>
                  Customer name
                  <Input
                    autoFocus
                    required
                    minLength={2}
                    maxLength={160}
                    {...fe.field("name")} value={customer.name}
                    onChange={(event) => setCustomer({ ...customer, name: event.target.value })}
                  />
                {fe.error("name")}</label>
                <div className="books-form-grid">
                  <label>
                    Email
                    <Input
                      type="email"
                      maxLength={254}
                      {...fe.field("email")} value={customer.email}
                      onChange={(event) => setCustomer({ ...customer, email: event.target.value })}
                    />
                  {fe.error("email")}</label>
                  <label>
                    Telephone
                    <Input
                      maxLength={40}
                      {...fe.field("telephone")} value={customer.telephone}
                      onChange={(event) =>
                        setCustomer({ ...customer, telephone: event.target.value })
                      }
                    />
                  {fe.error("telephone")}</label>
                </div>
                <label>
                  Tax identification number
                  <Input
                    maxLength={80}
                    {...fe.field("taxId")} value={customer.taxId}
                    onChange={(event) => setCustomer({ ...customer, taxId: event.target.value })}
                  />
                {fe.error("taxId")}</label>
                <label>
                  Billing address
                  <textarea
                    maxLength={500}
                    {...fe.field("billingAddress")} value={customer.billingAddress}
                    onChange={(event) =>
                      setCustomer({ ...customer, billingAddress: event.target.value })
                    }
                  />
                {fe.error("billingAddress")}</label>
              </>
            )}
            {dialog === "account" && (
              <>
                <div className="books-form-grid">
                  <label>
                    Account code
                    <Input
                      autoFocus
                      required
                      maxLength={20}
                      {...fe.field("code")} value={account.code}
                      onChange={(event) =>
                        setAccount({ ...account, code: event.target.value.toUpperCase() })
                      }
                      placeholder="e.g. 4200"
                    />
                  {fe.error("code")}</label>
                  <label>
                    Classification
                    <select
                      {...fe.field("accountType")} value={account.accountType}
                      onChange={(event) =>
                        setAccount({
                          ...account,
                          accountType: event.target.value as typeof account.accountType,
                        })
                      }
                    >
                      {Object.entries(accountTypeLabels).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  {fe.error("accountType")}</label>
                </div>
                <label>
                  Account name
                  <Input
                    required
                    minLength={2}
                    maxLength={120}
                    {...fe.field("name")} value={account.name}
                    onChange={(event) => setAccount({ ...account, name: event.target.value })}
                  />
                {fe.error("name")}</label>
                <label>
                  Parent account (optional)
                  <select
                    {...fe.field("parentId")} value={account.parentId}
                    onChange={(event) => setAccount({ ...account, parentId: event.target.value })}
                  >
                    <option value="">No parent</option>
                    {data.accounts.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.code} · {item.name}
                      </option>
                    ))}
                  </select>
                {fe.error("parentId")}</label>
              </>
            )}
            {dialog === "tax" && (
              <>
                <div className="books-form-grid">
                  <label>
                    Tax code
                    <Input
                      autoFocus
                      required
                      maxLength={20}
                      {...fe.field("code")} value={tax.code}
                      onChange={(event) =>
                        setTax({ ...tax, code: event.target.value.toUpperCase() })
                      }
                      placeholder="e.g. VAT12"
                    />
                  {fe.error("code")}</label>
                  <label>
                    Rate %
                    <Input
                      type="number"
                      required
                      min="0"
                      max="100"
                      step="0.0001"
                      {...fe.field("rate")} value={tax.rate}
                      onChange={(event) => setTax({ ...tax, rate: Number(event.target.value) })}
                    />
                  {fe.error("rate")}</label>
                </div>
                <label>
                  Tax name
                  <Input
                    required
                    minLength={2}
                    maxLength={120}
                    {...fe.field("name")} value={tax.name}
                    onChange={(event) => setTax({ ...tax, name: event.target.value })}
                  />
                {fe.error("name")}</label>
                <div className="books-form-grid">
                  <label>
                    Effective from
                    <Input
                      type="date"
                      required
                      {...fe.field("effectiveFrom")} value={tax.effectiveFrom}
                      onChange={(event) => setTax({ ...tax, effectiveFrom: event.target.value })}
                    />
                  {fe.error("effectiveFrom")}</label>
                  <label>
                    Effective to (optional)
                    <Input
                      type="date"
                      {...fe.field("effectiveTo")} value={tax.effectiveTo}
                      onChange={(event) => setTax({ ...tax, effectiveTo: event.target.value })}
                    />
                  {fe.error("effectiveTo")}</label>
                </div>
              </>
            )}
            {dialog === "settings" && (
              <>
                <div className="books-form-grid">
                  <label>
                    Invoice prefix
                    <Input
                      required
                      maxLength={10}
                      {...fe.field("invoicePrefix")} value={settings.invoicePrefix}
                      onChange={(event) =>
                        setSettings({ ...settings, invoicePrefix: event.target.value })
                      }
                    />
                  {fe.error("invoicePrefix")}</label>
                  <label>
                    Default payment terms (days)
                    <Input
                      type="number"
                      required
                      min="0"
                      max="365"
                      {...fe.field("paymentTermsDays")} value={settings.paymentTermsDays}
                      onChange={(event) =>
                        setSettings({ ...settings, paymentTermsDays: Number(event.target.value) })
                      }
                    />
                  {fe.error("paymentTermsDays")}</label>
                </div>
                <label className="settings-checkbox">
                  <input
                    type="checkbox"
                    checked={settings.taxRegistered}
                    onChange={(event) =>
                      setSettings({ ...settings, taxRegistered: event.target.checked })
                    }
                  />
                  <span>Enable VAT charging on invoices</span>
                </label>
                {settings.taxRegistered && (
                  <label>
                    Tax registration number
                    <Input
                      required
                      maxLength={80}
                      {...fe.field("taxRegistrationNumber")} value={settings.taxRegistrationNumber}
                      onChange={(event) =>
                        setSettings({ ...settings, taxRegistrationNumber: event.target.value })
                      }
                    />
                  {fe.error("taxRegistrationNumber")}</label>
                )}
                <p className="section-note">
                  This configures invoice tax calculations only. It does not enable or certify
                  EFRIS.
                </p>
              </>
            )}
            {fe.summary}
            <div className="form-actions">
              <Button type="button" variant="outline" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button disabled={busy} type="submit">
                {busy ? <LoaderCircle className="animate-spin" /> : <Plus />}Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
