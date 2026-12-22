# Vermaak Suite: fixes, app activation, better dashboard, stronger Books, super admin

Work in the phases below. Build ONLY Phase 1 now. At the end of each phase, run the tests, tell me what changed, what you tested and what is unfinished, then STOP until I say "Start Phase 2", and so on. Do not publish.

## Rules for every phase
- Follow AGENTS.md. Extend the existing modules; do not rebuild working screens.
- Make every financial change through a transactional, permission-checked database function. Posted journals stay immutable and balanced. Reports use posted journals only.
- Enforce every permission in the database and server functions as well as the UI.
- Do not delete or alter existing customer data. Migrations must be safe for current organisations.
- No fake data, dead buttons or simulated features. Label unfinished apps "Coming soon".
- Do not claim EFRIS, bank-feed or mobile-money integration.
- Every screen needs loading, empty, error and success states, and must work at 360px width.
- Add tests for each financial rule and permission.

## PHASE 1: Urgent fixes
1. Financial years: Books has only FY2026, so 2027 dates are rejected. Add a function and an "Open next year" button in Books settings that creates the next year and its 12 periods without duplicates or overlaps. Create the next year automatically when the current one has 60 days or less left. Open FY2027 for entities already using Books. Respect financial_year_start_month, which setup currently ignores.
2. Overview balances: show cash, receivables and payables as balances up to the end date, not only movements since 1 January. Keep revenue and expenses for the selected period. Count every account marked cash_equivalent as cash, including user-added bank accounts.
3. Duplicate drafts: if "Save & post" saves an invoice but posting fails, keep the saved invoice ID so a retry updates that draft. Make creation idempotent.
4. Customer selection: a new invoice can default to a supplier because it uses the first business party. Start with "Select customer" and list only customer or both.
5. Errors: never show raw Zod JSON. Show plain messages beside each field and focus the first invalid one. Apply this to all forms.
6. Dates: "today" currently uses UTC. Use the organisation's time zone.
7. Posting: ask for confirmation with date, party and total before anything irreversible. Add "Save & post" to supplier bills.
8. Security: revoke anonymous EXECUTE on all tenant and financial functions, then confirm sign-up, invitations and Books still work.

## PHASE 2: App activation and user dashboard
An application must be inactive until it has been added.
1. Add organisation-level activation and a per-user dashboard list. Add an "apps.manage" permission, held by owners by default.
2. An app opens only when: it is released, the organisation has activated it, the user has permission, and the user has added it to their dashboard.
3. Someone with apps.manage can activate an app and add it to their own dashboard in one click. Other members can add apps already activated for them, or request activation.
4. Apps not added must not appear in the sidebar or launcher. Opening their URL directly shows an "Add this app" page. Enforce activation in server functions and database functions too.
5. Removing an app from a dashboard affects only that user. Deactivating it for the organisation needs confirmation, blocks access and keeps all data.
6. Automatically activate Books for organisations already using it, and add it for their members with Books permission.
7. Turn Applications into an App Library with search, categories, descriptions and Add, Open, Request and Coming soon states. Coming-soon apps can take a "Notify me" request but cannot be added.
8. Make the home dashboard useful:
   - the user's apps, which they can reorder
   - quick actions such as New invoice, Record payment, New bill and Invite member
   - "Needs attention": overdue invoices, bills due, approvals and unreconciled statements
   - money summary: cash, owed to us, we owe, and this month's profit
   - recent activity, a setup checklist with progress, and widgets the user can show, hide and reorder
   - only information the user has permission to see
9. Add global search, an in-app notification centre with preferences, and a Help menu with guides and "Contact support".
10. Remember the user's theme and last organisation.

## PHASE 3: Books ease of use and daily work
1. Group navigation as Overview, Sales, Purchases, Banking, Accounting, Reports and Settings. Keep the section, filters and open record in the URL so refresh, Back and shared links work.
2. Use at least 14px for content and 12px for labels, with accessible contrast and touch targets of about 44px. On phones, use a menu drawer and show tables and invoice lines as cards with no sideways scrolling.
3. Use plain language, such as "Record payment received" instead of "Post receipt". Add short help for accounting terms.
4. Add a guided setup: business details and logo, financial year, VAT, bank and mobile money accounts, opening balances, first customer, first invoice.
5. Professional invoices: logo, business and customer details, TIN, line items, VAT, balance and payment instructions. Add preview, print, PDF download, duplicate and receipt PDF.
6. Sharing: a secure, revocable, expiring customer link, plus a WhatsApp share button that opens a prefilled message. Build email sending to stay disabled, with a clear reason, until a sender domain is verified. Log when an invoice was sent and viewed.
7. Edit and archive customers and suppliers, each with a profile showing balance, documents and statement. Allow adding one without leaving an invoice or bill.
8. Save reusable products and services with default price, account and tax.
9. Import customers, suppliers, products and opening balances from CSV/XLSX with a template, column mapping, preview and row-level errors. Opening balances must balance before posting.
10. Add filters, sorting, pagination and export to all lists. Remove hidden limits that omit older records.
11. Autosave form progress and warn before losing unsaved changes.

## PHASE 4: Complete Books accounting
1. Customer credit notes, supplier credits, refunds, and customer and supplier advances.
2. Bill, receipt and payment reversals through linked reversal journals.
3. Manual journals with draft, approval, posting and reversal.
4. One payment allocated across several invoices or bills.
5. Quotations that convert to invoices, recurring invoices and bills, and payment reminders.
6. Quick expenses with receipt attachments. Private attachments on all source documents.
7. Period closing and reopening with permission, reason and audit record.
8. Approval rules by amount for bills, payments and journals. Optionally prevent people approving their own entries.
9. Bank reconciliation suggestions, and "Create transaction" from an unmatched statement line.
10. VAT summary, withholding tax records, budgets versus actuals, and branch, department and project tagging.
11. Drill-down from every report figure to its journal and source document. PDF and XLSX exports, and comparison with the previous period.
12. Multi-currency last, with rates and realised and unrealised gains or losses.
13. A separate, clearly labelled demo organisation whose trial balance, subledgers, bank reconciliation and statements all agree.
List in docs/books.md the tax and accounting rules that a qualified accountant must review.

## PHASE 5: Super admin dashboard for the Vermaak operations team
1. Create a separate /admin area for Vermaak staff only. Keep staff roles in their own table, unrelated to customer roles. Nobody may grant themselves access. Set [YOUR EMAIL] as the first Super Admin through a one-time secure migration that requires an existing, verified account.
2. Roles: Super Admin, Operations, Support, Finance and Read-only, each with limited permissions. Require multi-factor authentication for all staff.
3. Overview: organisations, active users, sign-ups, organisations with two or more members active weekly, app activations, Books setup completion, failed actions and open tickets, with date filters.
4. Organisations: search and view profile, members, activated apps, plan, KYC status and activity. Suspend or reactivate with a reason and confirmation. Suspension must be enforced in the database and never delete data.
5. Users: search, view status and memberships, resend invitations, trigger password reset and deactivate access. Never display or set passwords.
6. KYC: a review queue with approve, reject or request more information, reviewer and notes. Keep "self-declared" separate from "reviewed by Vermaak".
7. Applications: control release status, feature flags, early access and per-organisation availability. View "Notify me" requests.
8. Support: tickets from the Help menu with category, priority, assignee, replies, internal notes and status.
9. Plans: manage plan, trial, limits and subscription status manually. Do not add online billing yet.
10. Communication: announcements and maintenance notices to all or selected organisations.
11. System health: errors, failed jobs, failed emails and import failures, without exposing secrets.
12. Privacy: staff cannot see a customer's invoices, ledgers, bank data or documents by default. The organisation owner must approve support access, which is read-only, time-limited, revocable, visible in a banner and fully logged. No staff member can post or edit customer accounts.
13. Audit: record every staff action with person, time, target, reason and before/after values. The log cannot be edited or deleted.
14. Test that customers, former staff and lower staff roles cannot reach admin pages, functions or data.

## Finished means
A new user can create an organisation, add Books, complete setup, send an invoice, record its payment and read their profit on a phone without help. All tests pass, the trial balance balances, and no organisation can see another's data.

Start with Phase 1 only.