import { createFileRoute } from '@tanstack/react-router'
import { Workspace } from '@/components/workspace'
import { identityOptions } from '@/lib/platform.queries'
import { pageHead } from '@/lib/platform'

export const Route = createFileRoute('/_authenticated/organisation-kyc')({
  validateSearch: (search: Record<string, unknown>): { org?: string } => typeof search['org'] === 'string' ? { org: search['org'] } : {},
  head: () => pageHead('Organisation KYC', 'Private business identity, contact and ownership details for your Vermaak organisation.'),
  loader: ({ context }) => context.queryClient.ensureQueryData(identityOptions), component: Page,
})
function Page() { const search = Route.useSearch(); return <Workspace view="kyc" {...(search.org ? { selectedOrg: search.org } : {})}/> }