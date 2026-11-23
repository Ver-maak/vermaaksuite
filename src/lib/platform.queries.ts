import { queryOptions } from '@tanstack/react-query'
import { getIdentity, getStructure } from './platform.functions'
import { scopeKey } from './platform'
export const identityOptions = queryOptions({ queryKey: ['identity'], queryFn: () => getIdentity(), staleTime: 30_000 })
export const structureOptions = (organisationId: string) => queryOptions({ queryKey: scopeKey(organisationId), queryFn: () => getStructure({ data: { organisationId } }), staleTime: 15_000 })