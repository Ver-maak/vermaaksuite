import { createFileRoute } from '@tanstack/react-router'
import { Workspace } from '@/components/workspace'
import { identityOptions } from '@/lib/platform.queries'
import { pageHead } from '@/lib/platform'
const validateSearch = (search: Record<string, unknown>): { org?: string } => typeof search['org'] === 'string' ? { org: search['org'] } : {}
export const Route = createFileRoute('/_authenticated/workspace')({ validateSearch, head: () => pageHead('Workspace overview', 'Your authorised organisations and Vermaak workspace readiness.'), loader: ({ context }) => context.queryClient.ensureQueryData(identityOptions), component: Page })
function Page() { const search = Route.useSearch(); return <Workspace view="overview" {...(search.org ? { selectedOrg: search.org } : {})}/> }