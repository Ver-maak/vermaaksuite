# Vermaak Enterprise Cloud — foundation architecture

## Scope and sequence
Implement Sprint 0.1 first. The seven business applications are future bounded domains, not disconnected databases. No financial, marketing-delivery or regulatory claims are made at this stage.

## Architecture
React 19 / TanStack Start / TypeScript, semantic Tailwind v4 and shadcn controls. TanStack Query owns tenant-scoped server state. Cloud Auth owns credentials, confirmation, recovery and OAuth. PostgreSQL owns tenancy and transactional organisation creation. Authenticated server functions use the generated bearer middleware and RLS-scoped client. No privileged client is needed for ordinary workspace operations.

## Identity and permission model
One auth identity can belong to many organisations. Profiles contain user-editable personal information, never roles. Memberships are separate tenant-scoped records; role assignments are separate records referencing membership. Sprint 0.1 supplies owner, administrator and read-only membership roles only. Full configurable application/record/field permissions are Sprint 0.2. Only owners/administrators may change organisation structure. No member can directly grant themselves privileges or create arbitrary memberships.

## Shared model
profiles → organisation_memberships → organisations → legal_entities → branches → departments.
membership_roles → organisation_memberships. Audit events reference the organisation and verified actor. Composite tenant foreign keys prevent cross-tenant entity/branch/department links. Departments can optionally reference a branch. Organisation creation atomically creates owner membership, owner role and a primary legal entity.

Future party directory is shared by CRM/Campaigns/Books; catalogue is shared by CRM/Books; Books alone owns posted accounting; Drive owns private files. Applications reference these shared records.

## Security boundaries
RLS denies anonymous access to all tenant data. Security-definer membership checks use auth.uid(), fixed search_path and explicit active status checks. Public RPC organisation creation requires a verified signed-in identity; creator IDs are never accepted from the client. Structure mutations are separately permission-checked by RLS. Cache is cancelled and cleared before organisation switching and sign-out. Audit rows are append-only and written by trusted triggers. Profile creation trigger is tested against signup. No roles are read from editable user metadata.

## Acceptance criteria — Sprint 0.1
1. Registration preserves email confirmation; sign-in and sign-out operate with managed credentials.
2. Recovery only allows password change with a valid recovery session.
3. Personal profile survives refresh; another user cannot read or edit it.
4. Creating an organisation atomically creates its owner membership and legal entity.
5. Authorised users can switch organisations without stale records, including after reload.
6. Owners can add legal entities, branches and departments; ordinary members cannot.
7. Two independent organisations cannot read or mutate each other's structure through direct Data API or RPC calls.
8. Composite references reject cross-tenant parents; inactive membership grants no access.
9. Users cannot directly modify memberships or role assignments.
10. Structure writes produce immutable audit events.

## Test strategy
Vitest covers schemas and scope keys. Browser tests use a real test account, create independent organisations, add structure and verify reload/switching/sign-out. Direct API tests attempt cross-tenant reads/writes, role escalation and cross-tenant parent links. Report each observed test rather than declaring the whole SaaS complete.

## Known limitations / deployment
Sprint 0.1 is not the full specification. MFA, invitation acceptance, session/device controls, suspension administration, custom roles, entitlements, resumable onboarding, application workflows, files, financial posting and integration providers await their respective sprints. Managed authentication supplies provider-side rate controls; bespoke suspicious-login monitoring is not yet implemented. Social login must be independently exercised with provider accounts. Production backup/recovery, regulatory compliance and security review require independent validation. Publish only after foundation checks; no live SaaS payments are configured.