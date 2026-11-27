import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { invitationSchema, memberSchema, membersSchema, permissionKeys, receivedSchema, roleSchema } from './team'
import type { Tables } from '@/integrations/supabase/types'

type TeamData = { inbox: z.infer<typeof receivedSchema>; members: z.infer<typeof membersSchema>; roles: Tables<'organisation_role_definitions'>[]; invitations: Tables<'organisation_invitations'>[]; permissions: (typeof permissionKeys)[number][]; owner: boolean }

const scope = z.object({ organisationId: z.string().uuid() })
export const getTeam = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ organisationId: z.string().uuid().optional() }))
  .handler(async ({ data, context }): Promise<TeamData> => {
    const received = await context.supabase.rpc('get_received_invitations')
    if (received.error) throw new Error('Unable to load invitations.')
    const inbox = receivedSchema.parse(received.data)
    if (!data.organisationId) return { inbox, members: [], roles: [], invitations: [], permissions: [], owner: false }
    const org = data.organisationId
    const [members, roles, invitations, owner, ...checks] = await Promise.all([
      context.supabase.rpc('get_organisation_team', { p_org: org }),
      context.supabase.from('organisation_role_definitions').select('*').eq('organisation_id', org).order('name'),
      context.supabase.from('organisation_invitations').select('*').eq('organisation_id', org).order('created_at', { ascending: false }).limit(200),
      context.supabase.rpc('is_organisation_owner', { org }),
      ...permissionKeys.map(permission => context.supabase.rpc('has_organisation_permission', { org, permission })),
    ])
    if (members.error || roles.error || invitations.error || owner.error || checks.some(check => check.error)) throw new Error('Unable to load your organisation team.')
    return { inbox, members: membersSchema.parse(members.data), roles: roles.data, invitations: invitations.data, owner: owner.data === true,
      permissions: permissionKeys.filter((_, index) => checks[index]?.data === true) }
  })

export const saveRole = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(roleSchema).handler(async ({ data, context }) => {
  const result = data.id
    ? await context.supabase.rpc('save_organisation_role', { p_org: data.organisationId, p_id: data.id, p_name: data.name, p_permissions: data.permissions })
    : await context.supabase.rpc('create_organisation_role', { p_org: data.organisationId, p_name: data.name, p_permissions: data.permissions })
  if (result.error) throw new Error('Role could not be saved. Only the owner can configure roles; names must be unique.')
  return result.data
})
export const inviteMember = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(invitationSchema).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('create_team_invitation', { p_org: data.organisationId, p_email: data.email, p_role: data.roleId })
  if (result.error) throw new Error(result.error.message)
  return { id: result.data, delivery: 'link_only' as const }
})
export const respondInvitation = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ invitationId: z.string().uuid(), accept: z.boolean() })).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('respond_team_invitation', { p_invite: data.invitationId, p_accept: data.accept })
  if (result.error) throw new Error(result.error.message)
  return result.data
})
export const revokeInvitation = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(scope.extend({ invitationId: z.string().uuid() })).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('revoke_team_invitation', { p_org: data.organisationId, p_invite: data.invitationId })
  if (result.error) throw new Error('Invitation could not be cancelled. Check your organisation permissions.')
  return { success: true }
})
export const updateMember = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(memberSchema).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('update_team_member', { p_org: data.organisationId, p_member: data.memberId, p_role: data.roleId, p_active: data.active })
  if (result.error) throw new Error(result.error.message)
  return { success: true }
})