import { createFileRoute } from '@tanstack/react-router'
import { Workspace } from '@/components/workspace'
import { identityOptions } from '@/lib/platform.queries'
import { pageHead } from '@/lib/platform'

export const Route = createFileRoute('/_authenticated/applications')({
  validateSearch: (search: Record<string, unknown>): { org?: string } => typeof search['org'] === 'string' ? { org: search['org'] } : {},
  head: () => pageHead('Applications', 'Vermaak CRM, Books, Expense, Projects, Drive, Forms and Campaigns — coming soon.'),
  loader: ({ context }) => context.queryClient.ensureQueryData(identityOptions), component: Page,
})
function Page() { const search = Route.useSearch(); return <Workspace view="applications" {...(search.org ? { selectedOrg: search.org } : {})}/> }