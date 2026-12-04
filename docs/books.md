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
Supplier bills and payments, credit notes, customer advances, banking and reconciliation, recurring documents, opening-balance imports, manual and reversing journals, period closing, budgets, foreign currencies, exports and additional financial statements remain separate increments. No visible placeholder represents these as complete.
