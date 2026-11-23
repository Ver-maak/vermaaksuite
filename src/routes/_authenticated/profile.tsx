import { createFileRoute } from '@tanstack/react-router'
import { Workspace } from '@/components/workspace'
import { identityOptions } from '@/lib/platform.queries'
import { pageHead } from '@/lib/platform'
export const Route = createFileRoute('/_authenticated/profile')({ validateSearch: (search: Record<string, unknown>): { org?: string } => typeof search['org'] === 'string' ? { org: search['org'] } : {}, head: () => pageHead('My profile', 'Manage your shared Vermaak identity and personal preferences.'), loader: ({ context }) => context.queryClient.ensureQueryData(identityOptions), component: Page })
function Page() { const search = Route.useSearch(); return <Workspace view="profile" {...(search.org ? { selectedOrg: search.org } : {})}/> }