import { useEffect, useState } from "react";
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
import { InvoiceEditor } from "./invoice-editor";
import { BooksFinancePanel } from "./books-finance-panel";
import { BooksZone, useBooksToday } from "./books-zone";
import { PostingConfirm } from "./posting-confirm";
import { useFormErrors } from "@/hooks/use-form-errors";
import type { Tables } from "@/integrations/supabase/types";
import type { BooksSearch } from "@/lib/books-nav";

type Tab =
  | "overview"
  | "invoices"
  | "customers"
  | "purchases"
  | "banking"
  | "accounts"
  | "taxes"
  | "reports"
  | "settings";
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
  const [legalEntityId, setLegalEntityId] = useState(
    entities.find((entity) => entity.id === nav.entity)?.id ?? entities[0]?.id ?? "",
  );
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
            onChange={(event) => setLegalEntityId(event.target.value)}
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
}: {
  organisationId: string;
  legalEntityId: string;
  currency: string;
  nav: BooksSearch;
}) {
  const today = useBooksToday();
  const fe = useFormErrors();
  const year = today.slice(0, 4);
  const [tab, setTab] = useState<Tab>(
    nav.section === "sales"
      ? nav.tab === "customers"
        ? "customers"
        : "invoices"
      : nav.section === "purchases" || nav.section === "banking" || nav.section === "reports"
        ? nav.section
        : "overview",
  );
  const [from, setFrom] = useState(`${year}-01-01`);
  const [to, setTo] = useState(`${year}-12-31`);
  const { data } = useSuspenseQuery(booksOptions(organisationId, legalEntityId, from, to));
  const startMonth = data.settings?.financial_year_start_month ?? 1;
  // Reports default to the entity's own financial year when it does not start in January.
  useEffect(() => {
    if (startMonth === 1) return;
    const range = financialYearRange(today, startMonth);
    setFrom(range.from);
    setTo(range.to);
  }, [startMonth, today]);
  const [setupMonth, setSetupMonth] = useState(1);
  const [yearConfirm, setYearConfirm] = useState(false);
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  const [invoiceOpen, setInvoiceOpen] = useState(nav.section === "sales" && nav.record === "new");
  const [dialog, setDialog] = useState<"customer" | "account" | "tax" | "settings" | null>(null);
  const [filter, setFilter] = useState("");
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
  const openInvoice = (id: string | null) => {
    setInvoiceId(id);
    setInvoiceOpen(true);
    setError("");
  };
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
      toast.success("Books is ready with a chart of accounts and open periods");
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
  if (!data.settings)
    return (
      <section className="books-setup">
        <BookOpen />
        <span className="eyebrow">LEGAL ENTITY ACCOUNTING</span>
        <h2>Set up Books for this legal entity</h2>
        <p>
          Create a practical chart of accounts, a financial year with twelve open periods,
          zero-rated and 18% VAT codes, and invoice settings. VAT charging stays off until you
          enable it.
        </p>
        <div className="books-setup-notes">
          <span>
            <CircleCheck />
            Balanced double-entry journals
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
  const customers = data.customers.filter((customer) =>
    ["customer", "both"].includes(customer.kind),
  );
  const outstanding = data.invoices.filter(
    (invoice) => invoice.status === "issued" && invoice.total > invoice.amount_paid,
  );
  const overdue = outstanding.filter((invoice) => invoice.due_date < today);
  const latestYear = [...data.years].sort((a, b) => b.ends_on.localeCompare(a.ends_on))[0];
  const nextYearOpen = data.years.some((item) => item.starts_on > today);
  const visibleInvoices = data.invoices.filter((invoice) =>
    `${invoice.invoice_number ?? "draft"} ${data.customers.find((customer) => customer.id === invoice.customer_id)?.name ?? ""}`
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  return (
    <>
      <div className="books-tabs" role="tablist" aria-label="Books sections">
        {(
          [
            "overview",
            "invoices",
            "customers",
            "purchases",
            "banking",
            "accounts",
            "taxes",
            "reports",
            "settings",
          ] as const
        ).map((value) => (
          <Button
            variant="ghost"
            key={value}
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? "active" : ""}
            onClick={() => {
              setTab(value);
              setFilter("");
            }}
          >
            {value === "overview"
              ? "Overview"
              : value === "invoices"
                ? "Invoices"
                : value === "customers"
                  ? "Customers"
                  : value === "purchases"
                    ? "Purchases"
                    : value === "banking"
                      ? "Banking"
                      : value === "accounts"
                        ? "Chart of accounts"
                        : value === "taxes"
                          ? "Taxes"
                          : value === "reports"
                            ? "Reports"
                            : "Settings"}
          </Button>
        ))}
      </div>
      <div className="books-section-heading">
        <div>
          <h2>
            {tab === "overview"
              ? "Financial overview"
              : tab === "invoices"
                ? "Customer invoices"
                : tab === "customers"
                  ? "Shared customer directory"
                  : tab === "purchases"
                    ? "Purchases & supplier payments"
                    : tab === "banking"
                      ? "Banking & reconciliation"
                      : tab === "accounts"
                        ? "Chart of accounts"
                        : tab === "taxes"
                          ? "Effective-dated tax rates"
                          : tab === "reports"
                            ? "Posted accounting reports"
                            : "Books settings"}
          </h2>
          <p>
            {tab === "overview"
              ? "Actuals from posted journals only; drafts never appear as revenue."
              : tab === "invoices"
                ? `${data.invoices.length} invoices · ${outstanding.length} outstanding · ${overdue.length} overdue`
                : tab === "customers"
                  ? "These customer records are shared with future CRM and Campaigns workflows."
                  : tab === "reports"
                    ? "Every amount is traceable to an immutable journal line."
                    : `Legal entity currency: ${currency}`}
          </p>
        </div>
        <div className="flex gap-2">
          {tab === "customers" && data.canManage && (
            <Button onClick={() => openDialog("customer")}>
              <Plus />
              Add customer
            </Button>
          )}
          {tab === "accounts" && data.canManage && (
            <Button onClick={() => openDialog("account")}>
              <Plus />
              Add account
            </Button>
          )}
          {tab === "taxes" && data.canManage && (
            <Button onClick={() => openDialog("tax")}>
              <Plus />
              Add tax rate
            </Button>
          )}
          {tab === "settings" && data.canManage && (
            <Button onClick={() => openDialog("settings")}>
              <Settings2 />
              Edit settings
            </Button>
          )}
          {(tab === "overview" || tab === "invoices") && data.canManage && (
            <Button
              onClick={() => {
                if (customers.length) openInvoice(null);
                else {
                  setTab("customers");
                  openDialog("customer");
                  toast.info("Add a customer before creating an invoice");
                }
              }}
            >
              <Plus />
              New invoice
            </Button>
          )}
        </div>
      </div>
      {tab === "overview" && (
        <>
          <div className="books-metrics">
            {[
              {
                label: "Revenue",
                value: data.report.metrics.revenue,
                icon: ArrowUpRight,
                detail: `Posted income · ${from} to ${to}`,
              },
              {
                label: "Expenses",
                value: data.report.metrics.expenses,
                icon: FileChartColumn,
                detail: `Posted costs · ${from} to ${to}`,
              },
              {
                label: "Cash & bank",
                value: data.report.metrics.cash,
                icon: Landmark,
                detail: `Balance as at ${to} · all money accounts`,
              },
              {
                label: "Owed to you",
                value: data.report.metrics.receivables,
                icon: WalletCards,
                detail: `Receivables as at ${to}`,
              },
              {
                label: "You owe",
                value: data.report.metrics.payables,
                icon: HandCoins,
                detail: `Payables as at ${to}`,
              },
            ].map(({ label, value, icon: Icon, detail }) => (
              <article className="books-metric" key={label}>
                <span>
                  {label}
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
                <h2>Outstanding invoices</h2>
                <Button variant="link" onClick={() => setTab("invoices")}>
                  View all
                  <ArrowUpRight />
                </Button>
              </div>
              <InvoiceTable
                invoices={outstanding.slice(0, 8)}
                customers={data.customers}
                currency={currency}
                onOpen={openInvoice}
              />
            </section>
            <section className="books-control-card">
              <ShieldCheck />
              <h3>Accounting controls active</h3>
              <p>
                Every invoice must balance before posting. Posted journals cannot be edited or
                deleted; corrections use a separate reversal.
              </p>
              <div>
                <span>Open periods</span>
                <strong>{data.periods.filter((period) => period.status === "open").length}</strong>
              </div>
              <div>
                <span>Active accounts</span>
                <strong>{data.accounts.filter((account) => account.active).length}</strong>
              </div>
              <div>
                <span>VAT charging</span>
                <strong>{data.settings.tax_registered ? "Enabled" : "Off"}</strong>
              </div>
            </section>
          </div>
        </>
      )}
      {tab === "invoices" && (
        <>
          <div className="table-toolbar">
            <Input
              className="table-search"
              aria-label="Search invoices"
              placeholder="Search invoice or customer…"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </div>
          <InvoiceTable
            invoices={visibleInvoices}
            customers={data.customers}
            currency={currency}
            onOpen={openInvoice}
          />
        </>
      )}
      {tab === "customers" && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>CUSTOMER</th>
                <th>CONTACT</th>
                <th>TAX ID</th>
                <th>INVOICES</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((customer) => (
                <tr key={customer.id}>
                  <td>
                    <span className="table-name">
                      <Users />
                      {customer.name}
                    </span>
                    <small className="table-secondary">{customer.billing_address}</small>
                  </td>
                  <td>
                    {customer.email || "—"}
                    <small className="table-secondary">{customer.telephone}</small>
                  </td>
                  <td>{customer.tax_id || "—"}</td>
                  <td>
                    {data.invoices.filter((invoice) => invoice.customer_id === customer.id).length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!customers.length && (
            <div className="empty-state">
              <Users />
              <h3>No customers yet</h3>
              <p>Add your first customer to prepare an invoice.</p>
            </div>
          )}
        </div>
      )}
      {tab === "accounts" && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>CODE</th>
                <th>ACCOUNT</th>
                <th>CLASSIFICATION</th>
                <th>TYPE</th>
                <th>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {data.accounts.map((item) => (
                <tr key={item.id}>
                  <td>{item.code}</td>
                  <td>{item.name}</td>
                  <td>{accountTypeLabels[item.account_type as keyof typeof accountTypeLabels]}</td>
                  <td>{item.system_key ? "System mapping" : "Custom"}</td>
                  <td>
                    <span className="neutral-tag">{item.active ? "Active" : "Archived"}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {tab === "taxes" && (
        <>
          <div className="section-note">
            <ShieldCheck size={15} />
            VAT registration is {data.settings.tax_registered ? "enabled" : "off"}. EFRIS
            integration is not configured.
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>CODE</th>
                  <th>NAME</th>
                  <th>RATE</th>
                  <th>EFFECTIVE FROM</th>
                  <th>EFFECTIVE TO</th>
                </tr>
              </thead>
              <tbody>
                {data.taxes.map((item) => (
                  <tr key={item.id}>
                    <td>{item.code}</td>
                    <td>{item.name}</td>
                    <td>{item.rate}%</td>
                    <td>{item.effective_from}</td>
                    <td>{item.effective_to ?? "Open ended"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {tab === "reports" && (
        <>
          <div className="report-filters">
            <label>
              From
              <Input
                aria-label="Report from date"
                type="date"
                value={from}
                max={to}
                onChange={(event) => setFrom(event.target.value)}
              />
            </label>
            <label>
              To
              <Input
                aria-label="Report to date"
                type="date"
                value={to}
                min={from}
                onChange={(event) => setTo(event.target.value)}
              />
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
          />
          <section className="report-section">
            <div className="section-title">
              <h2>Trial balance</h2>
              <span className="neutral-tag">Posted actuals</span>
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
          <section className="report-section">
            <div className="section-title">
              <h2>General ledger</h2>
              <span className="text-xs text-muted-foreground">Latest 100 lines</span>
            </div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>DATE</th>
                    <th>JOURNAL</th>
                    <th>ACCOUNT</th>
                    <th>MEMO</th>
                    <th>DEBIT</th>
                    <th>CREDIT</th>
                  </tr>
                </thead>
                <tbody>
                  {data.report.ledger.map((row) => (
                    <tr key={row.id}>
                      <td>{row.entryDate}</td>
                      <td>{row.reference}</td>
                      <td>
                        {row.accountCode} · {row.accountName}
                      </td>
                      <td>{row.memo}</td>
                      <td>{row.debit ? formatMoney(row.debit, currency) : "—"}</td>
                      <td>{row.credit ? formatMoney(row.credit, currency) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      {(tab === "purchases" || tab === "banking") && (
        <BooksFinancePanel
          section={tab}
          organisationId={organisationId}
          legalEntityId={legalEntityId}
          currency={currency}
          base={data}
          from={from}
          to={to}
          setFrom={setFrom}
          setTo={setTo}
        />
      )}
      {tab === "settings" && (
        <div className="books-settings-grid">
          <section>
            <div className="section-title">
              <h2>Document & tax configuration</h2>
            </div>
            <dl className="settings-list">
              <div>
                <dt>Invoice prefix</dt>
                <dd>{data.settings.invoice_prefix}</dd>
              </div>
              <div>
                <dt>Next invoice</dt>
                <dd>
                  {data.settings.invoice_prefix}
                  {String(data.settings.next_invoice_number).padStart(5, "0")}
                </dd>
              </div>
              <div>
                <dt>Default payment terms</dt>
                <dd>{data.settings.payment_terms_days} days</dd>
              </div>
              <div>
                <dt>Tax registration</dt>
                <dd>
                  {data.settings.tax_registered
                    ? data.settings.tax_registration_number
                    : "VAT charging off"}
                </dd>
              </div>
              <div>
                <dt>Functional currency</dt>
                <dd>{currency}</dd>
              </div>
              <div>
                <dt>Financial year starts in</dt>
                <dd>{monthNames[startMonth - 1] ?? "January"}</dd>
              </div>
            </dl>
          </section>
          <section>
            <div className="section-title">
              <h2>Financial years & periods</h2>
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
                <span className="neutral-tag">{year.status}</span>
              </div>
            ))}
            <p className="section-note">
              {data.periods.filter((period) => period.status === "open").length} open monthly
              periods. Posting outside an open period is rejected. The next year opens
              automatically when the current one has 60 days or less left.
            </p>
          </section>
        </div>
      )}
      {invoiceOpen && (
        <InvoiceEditor
          organisationId={organisationId}
          legalEntityId={legalEntityId}
          currency={currency}
          invoiceId={invoiceId}
          data={data}
          onClose={() => setInvoiceOpen(false)}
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
function InvoiceTable({
  invoices,
  customers,
  currency,
  onOpen,
}: {
  invoices: Tables<"invoices">[];
  customers: Tables<"business_parties">[];
  currency: string;
  onOpen: (id: string) => void;
}) {
  const today = useBooksToday();
  return (
    <div className="data-table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>INVOICE</th>
            <th>CUSTOMER</th>
            <th>ISSUE / DUE</th>
            <th>STATUS</th>
            <th>TOTAL</th>
            <th>OUTSTANDING</th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((invoice) => {
            const balance = Math.max(0, invoice.total - invoice.amount_paid);
            const status =
              invoice.status === "void"
                ? "Reversed"
                : invoice.status === "draft"
                  ? "Draft"
                  : invoice.payment_status === "paid"
                    ? "Paid"
                    : invoice.due_date < today
                      ? "Overdue"
                      : invoice.payment_status === "partially_paid"
                        ? "Partly paid"
                        : "Issued";
            return (
              <tr key={invoice.id}>
                <td>
                  <Button variant="link" onClick={() => onOpen(invoice.id)}>
                    {invoice.invoice_number ?? "Draft invoice"}
                    <ArrowUpRight />
                  </Button>
                </td>
                <td>
                  {customers.find((customer) => customer.id === invoice.customer_id)?.name ??
                    "Customer"}
                </td>
                <td>
                  {invoice.issue_date}
                  <small className="table-secondary">Due {invoice.due_date}</small>
                </td>
                <td>
                  <span
                    className={
                      status === "Overdue"
                        ? "books-status overdue"
                        : status === "Paid"
                          ? "status-tag"
                          : "neutral-tag"
                    }
                  >
                    {status}
                  </span>
                </td>
                <td>{formatMoney(invoice.total, currency)}</td>
                <td>{invoice.status === "void" ? "—" : formatMoney(balance, currency)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!invoices.length && (
        <div className="empty-state">
          <ReceiptText />
          <h3>No invoices to show</h3>
          <p>Draft and issued invoices will appear here.</p>
        </div>
      )}
    </div>
  );
}
