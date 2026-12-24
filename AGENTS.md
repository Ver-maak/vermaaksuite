<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Application architecture
- Keep business domains in separate modules with shared identity, tenancy and authoritative data services; this prevents disconnected application records.
- Route private screens through the managed authenticated layout and use authenticated server functions plus RLS; UI gates alone do not secure private data.
- Store tenant role assignments separately from profiles and memberships; users must not be able to promote themselves by editing personal data.
- Create organisations through one transactional database function and use composite tenant parent keys; partial onboarding and cross-tenant references must be impossible.
- Key queries by active organisation and clear private caches before switching or signing out; stale tenant records must never remain visible.
- Keep role configuration owner-only and team mutations in tenant-locked database functions; recipient-confirmed invitations and permission-subset checks prevent privilege escalation.
- Store private KYC separately from member-readable organisation details and label submissions as self-declared; business data collection must not imply independent verification.
- Keep the application directory in one shared catalogue; unreleased domains must remain non-operational coming-soon entries.
- Books owns legal-entity-scoped double-entry records; all financial mutations use transactional database functions, and reports must derive only from immutable posted journals.
- Keep purchases, banking and financial statements in focused Books modules sharing the existing ledger; decimal line calculations, organisation-locked writes and one-to-one statement matches preserve financial consistency.
- Validate every form through the shared field-error hook and confirm irreversible actions through the shared posting confirmation; raw validation output must never reach users and nothing irreversible runs on a single click.
- Keep each member's dashboard application list in its own per-user table, changed only through database functions; what a member sees must not alter what the organisation or other members can use.
- Gate every application permission in the database on the organisation having activated the app and the member having added it, with role-only checks kept separate for granting roles; an app must be unusable through any path until both hold.
- Keep notifications, support requests and dashboard preferences private to their own user and written only through database functions or the member's own profile; one member's view must never expose another's.
- Record every amount that settles an invoice or bill as a dated settlement row and post new journals only through the shared journal helper; ageing, statements and the ledger must always agree.
- Keep Vermaak staff roles, permissions and audit in their own tables and functions, requiring a second sign-in factor and never reusing customer roles; no customer path may grant or reach staff access.
- Give staff no direct read of customer financial records; only an owner-approved, time-limited, logged, read-only function may show them, and no staff function may post or edit accounts.
