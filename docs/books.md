# Vermaak Books — first functional release

## Authoritative model
Books records belong to an organisation and one legal entity. Customer parties are organisation-level shared records intended for CRM and Campaigns as well as Books. Accounts, tax rates, invoices, receipts, periods and journals are legal-entity specific. Composite tenant keys prevent cross-entity references.

## Posting assumptions
- A posted customer invoice debits Accounts Receivable for its gross total, credits each line's selected revenue account for its discounted net amount, and credits Output VAT Payable for calculated tax.
- Tax-exclusive lines calculate tax on discounted net amounts. Tax-inclusive lines extract net revenue and tax from the discounted gross amount.
- A customer receipt debits the selected bank, cash or mobile-money account and credits Accounts Receivable. A receipt allocates to one invoice in this release and may settle it partially or fully.
- An unpaid issued invoice can be corrected only through a balanced reversal journal. Paid invoices must first be handled through later controlled refund or allocation-reversal workflows.
- Draft invoices have no ledger or report effect. Invoice accounting status and payment status are separate.
- Initial documents use the legal entity's functional currency with an exchange rate of 1. Foreign-currency posting and revaluation are not yet enabled.
- VAT charging is off by default. Enabling it requires a tax registration number. Effective-dated rates include zero-rated and Uganda standard 18% codes, but no EFRIS connection, certification or fiscal-invoice claim is made.

## Integrity controls
All financial writes use authenticated, permission-checked PostgreSQL functions. Posting and source status changes are atomic. Deferred journal checks reject missing, zero or unbalanced journals at commit. Journal rows reject updates and deletion. Source and receipt idempotency keys prevent duplicate accounting events. Posting outside an open accounting period is rejected.

## Reports
Overview metrics, the trial balance and general ledger derive exclusively from posted journal lines. Draft documents are not actuals. The first release includes customer invoices, receipts, shared customers, chart of accounts, taxes, settings, trial balance and general ledger.

## Later increments
Credit/debit notes, customer and supplier advances, refunds, recurring documents, manual and reversing journals, period closing, budgets, foreign currencies, withholding tax, payment scheduling and PDF/XLSX report exports remain separate increments. No visible placeholder represents these as complete.

## Purchases, banking and essential reports
- Supplier bills debit selected non-control expense/asset accounts and recoverable input VAT, and credit Accounts Payable. Supplier payments debit Accounts Payable and credit the selected money account. One payment settles one bill, partially or fully; overpayment and pre-bill payment dates are rejected.
- Purchase orders are draft commitments with posting-permission approval, convertible into one draft bill. They never affect actual expenditure. Orders and bill lines use exact decimal two-place rounding; VAT remains off until configured.
- Money accounts share the chart of accounts. Transfers debit the destination and credit the source; charges debit an expense account and credit the money account. No live bank feed is configured.
- CSV/XLSX imports map dates, signed amounts or money-out/money-in columns, descriptions and references. Dates accept ISO or day/month/year. Each statement is limited to 1,000 rows and files to 5 MB. Opening balance plus signed movements must equal closing balance. Reimports are idempotent; overlapping imported transactions are rejected rather than silently discarded.
- Reconciliation matches statement rows one-to-one to same-account posted lines with equal signed amounts, including older outstanding entries. Every row must be matched and book balance less outstanding movements must equal closing statement balance before finalisation. Earlier open statements must be reconciled first. Finalised matches are locked.
- Profit and loss uses the selected date range; balance sheet includes all postings through the end date with accumulated earnings. Direct cash flow reconciles opening plus movements to closing cash, eliminates internal transfers, classifies non-cash asset portions of supplier payments as investing, and their VAT as operating. Financing transactions are not supported yet.
- Ageing and party statements derive as-of balances from posted documents and journals, with historical payments and reversals included by date. Ageing buckets are not overdue, 1–30, 31–60, 61–90 and over 90 days. Essential reports and party statements support CSV export.
- Bills have 50-row paging; orders/vouchers/statements display the latest 100 and bank activity/matching candidates the latest 1,000. Financial statement totals are not truncated by those display limits.

## Phase 1 fixes
- Financial years: `open_next_financial_year` (button in Settings) and `ensure_books_financial_years` (called when Books loads) add the next year and its 12 periods; a year is opened automatically when the latest one has 60 days or less left. A trigger rejects overlapping years. The start month is chosen at setup (`initialise_books_for_year`) and cannot be changed afterwards yet.
- Overview: revenue and expenses cover the selected period; cash, receivables and payables are balances up to the end date. Cash includes every `cash_equivalent` account.
- Drafts: invoices and supplier bills carry an `idempotency_key`; creating again with the same key updates the draft, or returns the document once posted.
- Dates: "today" is the organisation's time zone on screens (`dateToday`) and in the database (`books_today`).
- Posting, payments, reversals, transfers, order approval and reconciliation ask for confirmation showing date, party and total.
- Tenant and financial functions are not executable by signed-out callers. Phase 3 adds one narrow exception: the secret-token customer invoice read, which returns one invoice only while its link is active.
- Database rule tests: `src/test/books-phase1.database.test.ts` (needs `BOOKS_INTEGRATION_DATABASE_URL` and `BOOKS_TEST_USER_ID`; everything is rolled back).

## Phase 3: daily work
- Seven Books sections: Overview, Sales, Purchases, Banking, Accounting, Reports and Settings. Section, tab, entity, open invoice/bill, list filters/pages, report dates and banking account/statement are in the URL.
- Readable text and phone menu drawer; tables become labelled cards and invoice lines stack without sideways scrolling.
- Real setup checklist, business name/address/TIN/payment instructions and a small logo stored privately with Books settings.
- Invoice preview, printing, invoice PDF and payment receipt PDF. Duplicating an invoice starts a new document with new dates and its copied lines, without changing the original.
- Secret-token customer links expire in 1–90 days and can be revoked; only a hash is stored. The shared read returns only that invoice. Revocation, expiry, organisation suspension and Books deactivation block it. Customer views and WhatsApp handoffs are recorded; a WhatsApp handoff is not proof of delivery. Email sending stays disabled until a sender domain is verified.
- Customer/supplier profiles, balances, documents and statements, editing/archiving/restoring, and inline creation in invoices and bills.
- Reusable products/services and CSV/XLSX templates, column mapping, preview and row-level errors for parties, items and opening balances. Existing party names are skipped regardless of type; no existing customer records are overwritten.
- Opening balances are a single balanced immutable entry per entity, require posting permission and an open period, and reject control accounts for receivables/payables/VAT. Unpaid invoices and bills must be entered separately to preserve agreement with statements and ageing.
- Invoice, party, purchase and ledger lists are paged with search/filter/sort/export. Form progress is kept privately per signed-in member in Lovable Cloud and cleared on saving/finalising/discarding; leaving warns about unsaved changes.

### Phase 3 remaining acceptance work
- Banking statement/activity/matching lists still have the prior display limits (100 statements, 1,000 activity/candidate lines); full search/sort/paging/export for these lists remains unfinished. Reports are aggregate and are not cut off by these limits.
- Account/tax lists do not yet have the complete filter/sort/export controls.
- End-to-end checks of duplicate invoice, receipt PDF, valid customer sharing and autosave restoration through the screens remain to be done in a dedicated test organisation. These must not be tested by posting made-up documents into the customer's live organisation.
- The opening-balances setup step remains incomplete for a genuinely new business with no opening balances; a safe explicit “no balances to bring forward” choice remains to be added.

### Accountant review
A qualified accountant should review financial year/calendar choices; invoice and bill account mappings; VAT registration, eligibility of input VAT, effective rates and rounding; credit/reversal treatment; opening entries and unpaid invoice/bill migration; direct cash-flow classifications; as-of ageing and statement balances; and legal invoice/receipt content. No EFRIS certification, statutory compliance or withholding-tax support is claimed.
