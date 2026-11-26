import { queryOptions } from '@tanstack/react-query'
import { getTeam } from './team.functions'
import { getKyc } from './kyc.functions'

export const teamOptions = (organisationId: string) => queryOptions({ queryKey: ['organisation', organisationId, 'team'], queryFn: () => getTeam({ data: organisationId ? { organisationId } : {} }), staleTime: 10_000 })
export const kycOptions = (organisationId: string) => queryOptions({ queryKey: ['organisation', organisationId, 'kyc'], queryFn: () => getKyc({ data: { organisationId } }), staleTime: 10_000 })