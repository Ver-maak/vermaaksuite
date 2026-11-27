import { createFileRoute } from '@tanstack/react-router'
import { Workspace } from '@/components/workspace'
import { identityOptions } from '@/lib/platform.queries'
import { teamOptions } from '@/lib/team.queries'
import { pageHead } from '@/lib/platform'

export const Route = createFileRoute('/_authenticated/team')({
  validateSearch: (search: Record<string, unknown>): { org?: string; invite?: string } => ({ ...(typeof search['org'] === 'string' ? { org: search['org'] } : {}), ...(typeof search['invite'] === 'string' ? { invite: search['invite'] } : {}) }),
  head: () => pageHead('Team & access', 'Manage Vermaak organisation invitations, team roles and scoped permissions.'),
  loaderDeps: ({ search }) => ({ org: search.org }),
  loader: async ({ context, deps }) => {
    const identity = await context.queryClient.ensureQueryData(identityOptions)
    const org = identity.organisations.find(item => item.id === deps.org) ?? identity.organisations[0]
    await context.queryClient.ensureQueryData(teamOptions(org?.id ?? ''))
  },
  component: Page,
})
function Page() { const search = Route.useSearch(); return <Workspace view="team" {...(search.org ? { selectedOrg: search.org } : {})}/> }