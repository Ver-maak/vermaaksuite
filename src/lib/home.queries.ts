import { queryOptions } from '@tanstack/react-query'
import { getAppLibrary } from './apps.functions'
import { getDashboard, getNotifications, getSupportRequests, searchWorkspace } from './home.functions'

export const appLibraryOptions = (organisationId: string) => queryOptions({ queryKey: ['organisation', organisationId, 'apps'], queryFn: () => getAppLibrary({ data: { organisationId } }), staleTime: 10_000 })
export const dashboardOptions = (organisationId: string) => queryOptions({ queryKey: ['organisation', organisationId, 'dashboard'], queryFn: () => getDashboard({ data: { organisationId } }), staleTime: 15_000 })
export const searchOptions = (organisationId: string, query: string) => queryOptions({ queryKey: ['organisation', organisationId, 'search', query], queryFn: () => searchWorkspace({ data: { organisationId, query } }), staleTime: 15_000 })
export const notificationsOptions = queryOptions({ queryKey: ['notifications'], queryFn: () => getNotifications(), staleTime: 20_000, refetchInterval: 60_000 })
export const supportOptions = queryOptions({ queryKey: ['support'], queryFn: () => getSupportRequests(), staleTime: 20_000 })
