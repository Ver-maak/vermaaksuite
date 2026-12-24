# Vermaak development roadmap

## Netlify sign-in and additional admins
- [x] Return to /admin after sign-in while keeping managed authentication, staff approval and two-step checks; 14 focused tests pass. Browser verified signed-out redirect/reload, resumed approved-staff session returning to /admin, signed-in refresh and ordinary sign-in. Netlify redeploy and actual password submission remain unverified.
- [x] Confirmed existing staff approval accepts verified accounts from any email domain; clarified the staff screen and added email-domain regression coverage.
- [ ] Additional Super Admin assignments — left open at the user's request; no new accounts assigned. Any email domain remains eligible through existing Super Admin approval.
- [x] Hosting choice confirmed: keep Netlify with existing email/password sign-in for now; Google/Microsoft sign-in there remains unverified and deferred.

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
## Phased plan (docs/phased-plan.md) — Phase 1: urgent fixes (done; waiting for "Start Phase 2")
- [x] Financial years: "Open next year" in Books settings, automatic opening at 60 days, FY2027 opened for existing entities, start month chosen at setup.
- [x] Overview balances as at the end date; every cash-equivalent account counted as cash.
- [x] Idempotent invoice and bill drafts; retry after a failed posting updates the same draft.
- [x] New invoice and bill start with "Select customer/supplier"; only matching parties listed.
- [x] Plain field-level messages with focus on the first invalid field across Books, workspace, team, KYC and sign-in forms.
- [x] "Today" uses the organisation's time zone (screens and reversal dates).
- [x] Confirmation with date, party and total before posting, payments, reversals, transfers, approvals and reconciliation; "Save & post" on supplier bills.
- [x] Anonymous execute revoked on every public function; signed-in team and Books screens re-checked.
- [x] 50 unit tests pass; accounting rules verified in a rolled-back database run; screens checked signed-in at desktop and 360px.
- [ ] Not exercised end-to-end: a brand-new sign-up and accepting an invitation after the security change (no new accounts were created); saving and posting through the screens in the live organisation (no test records were written).
- [ ] Changing the financial year start month after setup is not offered yet.

## Add-app prompt (built with Phase 1 at the user's request)
- [x] Clicking an app prompts the member to add it; it appears on their dashboard, sidebar and launcher only after "OK, add it". Opening /books before adding shows an "Add Books" page. Coming-soon apps cannot be added. Removing affects only that member.

## Phase 2: app activation and user dashboard (done)
- [x] Organisation-level activation with an apps.manage permission (owners by default); Books activated for organisations already using it.
- [x] An app opens only when released, activated, permitted and added; enforced in the database for every Books table and function.
- [x] Activate & add in one click for managers; members add activated apps or request activation; deactivation confirmed, blocks access, keeps data.
- [x] App Library with search, categories, descriptions and Add, Open, Request and Coming soon states; "Notify me" for coming-soon apps.
- [x] Dashboard: reorderable apps, quick actions, needs attention, money summary, recent activity, setup checklist; widgets can be shown, hidden and reordered; permission-checked.
- [x] Global search, in-app notification centre with preferences, Help menu with guides and Contact support.
- [x] Theme and last organisation remembered on the member's profile.
- [x] 61 unit tests pass; activation, permission and privacy rules verified in a rolled-back database run; screens checked signed-in at desktop and 360px.
- [ ] "Notify me" interest and support messages are stored but nobody at Vermaak can read them until the Phase 5 admin area exists.
- [ ] Email notifications are not sent (no sender domain); notifications are in-app only.

## Phase 3: Books daily work (substantial delivery; acceptance not yet complete)
- [x] Seven-section navigation; section, tab, filters, dates and open records in the address.
- [x] Readable sizes, touch targets, phone menu drawer, labelled table cards and stacked invoice lines.
- [x] Plain language and short accounting explanations; real guided setup checklist.
- [x] Business details/logo, invoice preview/print/PDF/duplicate, payment receipt PDFs.
- [x] Secure revocable expiring customer links, WhatsApp handoff, sent/view history; email explicitly disabled.
- [x] Customer/supplier editing/archiving/profiles/statements, and inline creation within invoices and bills.
- [x] Reusable products/services and CSV/XLSX imports with template, mapping, preview and row errors.
- [x] Balanced one-time opening entries; permission and period checks; control accounts rejected.
- [x] Invoice, customer/supplier, purchase and ledger search/filter/sort/paging/export.
- [x] Private Cloud form progress and unsaved-change warnings; review's supplier-bill progress finding fixed.
- [x] 79 automated tests passed; rolled-back database rule checks passed; desktop and 360px screen checks and actual invoice PDF download passed. Build OK.
- [ ] Complete banking statement/activity/candidate paging/search/sort/export and account/tax list controls.
- [x] "Start with no opening balances" choice on the opening balances page.
- [ ] Full end-to-end acceptance in a dedicated test organisation, including valid sharing, receipt PDF, duplicate and autosave restoration; no invented accounting entries were posted to the customer's organisation.
- [ ] Email delivery waits on a verified sender domain; support operations and notify-me handling wait on Phase 5.

## Phase 4: complete Books accounting (built 24 Dec 2026)
- [x] Credit notes, supplier credits, advances, refunds; one payment across several invoices or bills.
- [x] Reversals of bills, receipts, payments, expenses, journals and unused credits through linked reversing entries.
- [x] Manual journals; approval limits for bills, payments and journals with optional no-self-approval.
- [x] Quotations that convert to invoices (with PDF), repeating invoices and bills, WhatsApp payment reminders with a log.
- [x] Quick expenses with private receipt files; private attachments on invoices and bills.
- [x] Month closing and reopening with permission, reason and record.
- [x] Bank match suggestions and "Create" from an unmatched statement line.
- [x] VAT summary, withholding tax records, budgets against actuals, branch/department/project tags.
- [x] Report drill-down, previous-period comparison, CSV/Excel/PDF export.
- [x] Accounting rules run in a temporary organisation and cancelled: ledger, ageing and statements agreed; 10 unit tests.
- [ ] Multi-currency with rates and exchange gains and losses: not built.
- [ ] Demo organisation with agreeing sample data: not built.
- [ ] Attachments on credits, journals, quotations and payments (only invoices, bills and expenses have the button).
- [ ] Not exercised through the screens with real entries: posting each new document type end to end, file upload, quotation PDF.

## Phase 5: operations area for Vermaak staff (built 24 Dec 2026)
- [x] /admin for staff only; staff roles in their own table; first Super Admin vermaakinc1@gmail.com set once; two-step sign-in required before any staff permission works.
- [x] Overview, organisations (suspend/reactivate), users (deactivate, password reset email, renew invitation), KYC review, applications, support tickets with replies and internal notes, plans, announcements, system health, audit log, staff.
- [x] Owner-approved, read-only, time-limited, revocable support access with a banner and logging on both sides.
- [x] Members see announcements, suspension notices, Vermaak's KYC decision and replies to their support requests.
- [x] Database checks run and cancelled: second factor required, every staff view loads, records need owner approval, revoked access blocked, ticket notes hidden from customers, KYC review, unbuilt apps cannot be released, per-organisation block and pause enforced, announcement audience, suspension enforced and reversible, customers cannot lift a suspension. 8 unit tests.
- [ ] Not run (the check was declined): former staff, lower staff roles and customers being refused every staff function; nobody changing their own staff role; the audit log refusing edits and deletes. A test file is in place for these.
- [ ] The operations screens beyond the two-step sign-in prompt have not been opened in a browser, because that needs the Super Admin's authenticator app.
- [ ] Plan limits are recorded but not enforced. Email failures are not tracked because no emails are sent yet.
