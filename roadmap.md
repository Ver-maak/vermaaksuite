# Vermaak development roadmap

- [x] Apply supplied Vermaak logo and matching favicon; verified desktop/mobile display and outlined next foundation steps.

- [ ] Sprint 0.1: identity, profiles (confirmed), organisations, membership, switching, legal entities, branches, departments, tenant isolation and tests.
- [ ] Sprint 0.2: configurable roles, invitations, resumable onboarding, entitlements and administration. Depends on Sprint 0.1 acceptance.
- [ ] Sprint 0.3: shared approvals, notifications, audit/search and private document infrastructure. Depends on Sprint 0.2 acceptance.
- [ ] Sprints 1.1–1.7: CRM → Books → Expense → Projects → Drive → Forms → Campaigns. Each depends on preceding acceptance.
- [ ] Sprint 1.8: cross-application workflows, reconciliation, performance, security and production review.

Current delivery extends the foundation into team administration; no business-application dashboards are simulated.

## Requested team and organisation updates
- [x] Organisation-scoped configurable roles and protected team administration.
- [x] Recipient-bound link invitations, acceptance and revocation.
- [x] Organisation KYC details with draft saving and truthful self-declaration status.
- [x] All seven applications visible as coming soon.
- [x] Signed-in acceptance flow, tenant isolation and permission tests (16 tests passed; owner and recipient UI verified).
- [ ] Invitation email delivery — blocked until an owned sender domain is configured; secure links and invitation inbox work now.

## Books — first functional release
- [x] Legal-entity accounting setup, configurable chart of accounts and effective-dated VAT.
- [x] Shared customer records and transactional draft invoice editing.
- [x] Atomic, balanced invoice posting with immutable journals and duplicate-posting protection.
- [x] Customer receipts with partial and full payment allocation.
- [x] Posted-actuals overview, invoice ledger, trial balance and general ledger.
- [x] Organisation permissions, tenant isolation and financial integrity tests.
- [ ] Later Books increments: credit notes, budgets, recurring documents, multi-currency revaluation, exports and period closing.

## Books — purchases, banking and essential reports
- [x] Supplier directory, draft bills, balanced posting, partial/full supplier payments and purchase orders.
- [x] Bank/cash/mobile-money activity, transfers, charges, CSV/Excel statement imports and controlled reconciliation.
- [x] Profit and loss, balance sheet, cash flow, receivable/payable ageing and customer/supplier statements.
- [x] Accounting, permission and cross-entity checks in rolled-back database transactions; signed-in desktop/mobile forms, CSV import previews and report downloads checked. Unit tests passed; independent review found no critical/high issues.