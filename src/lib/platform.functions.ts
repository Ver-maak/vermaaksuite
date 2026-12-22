import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'
import { organisationSchema, profileSchema, structureSchema } from './platform'

export const getIdentity = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const [profile, memberships, organisations, dashboardApps, organisationApps] = await Promise.all([
    context.supabase.from('profiles').select('*').eq('id', context.userId).single(),
    context.supabase.from('organisation_memberships').select('*, membership_roles(role, organisation_role_definitions(name))').eq('user_id', context.userId).eq('status', 'active').limit(200),
    context.supabase.from('organisations').select('*').order('created_at').limit(200),
    context.supabase.from('user_dashboard_apps').select('organisation_id, app_key, position').eq('user_id', context.userId).limit(1000),
    context.supabase.from('organisation_apps').select('organisation_id, app_key, status').limit(2000),
  ])
  if (profile.error || memberships.error || organisations.error || dashboardApps.error || organisationApps.error) throw new Error('Unable to load your workspace. Please try again.')
  return { profile: profile.data, memberships: memberships.data, organisations: organisations.data, dashboardApps: dashboardApps.data, organisationApps: organisationApps.data }
})
export const getStructure = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ organisationId: z.string().uuid() })).handler(async ({ data, context }) => {
  const { data: allowed } = await context.supabase.rpc('is_active_member', { org: data.organisationId })
  if (!allowed) throw new Error('You do not have access to this organisation.')
  const [entities, branches, departments, members, audit, managed] = await Promise.all([
    context.supabase.from('legal_entities').select('*').eq('organisation_id', data.organisationId).order('created_at'),
    context.supabase.from('branches').select('*').eq('organisation_id', data.organisationId).order('created_at'),
    context.supabase.from('departments').select('*').eq('organisation_id', data.organisationId).order('created_at'),
    context.supabase.from('organisation_memberships').select('*, membership_roles(role)').eq('organisation_id', data.organisationId),
    context.supabase.from('audit_logs').select('*').eq('organisation_id', data.organisationId).order('created_at', { ascending: false }).limit(20),
    context.supabase.rpc('can_manage_organisation', { org: data.organisationId }),
  ])
  if (entities.error || branches.error || departments.error || members.error || audit.error || managed.error) throw new Error('Unable to load organisation records.')
  return { entities: entities.data, branches: branches.data, departments: departments.data, members: members.data, audit: audit.data, canManage: managed.data }
})
export const createOrganisation = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(organisationSchema).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('create_organisation', { p_name: data.name, p_industry: data.industry, p_currency: data.currency })
  if (result.error) { console.error('create_organisation failed', result.error); throw new Error('Organisation could not be created. Please try again.') }
  return result.data
})
export const addStructure = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(structureSchema).handler(async ({ data, context }) => {
  const { data: allowed } = await context.supabase.rpc('can_manage_organisation', { org: data.organisationId })
  if (!allowed) throw new Error('You need structure management permission in this organisation.')
  const common = { organisation_id: data.organisationId, name: data.name }
  const result = data.kind === 'entity' ? await context.supabase.from('legal_entities').insert({ ...common, functional_currency: data.currency }) : data.kind === 'branch' && data.parentId ? await context.supabase.from('branches').insert({ ...common, legal_entity_id: data.parentId, location: data.location }) : await context.supabase.from('departments').insert({ ...common, branch_id: data.parentId ?? null })
  if (result.error) throw new Error('Record could not be saved. Check that its parent belongs to this organisation.')
  return { success: true }
})
export const saveProfile = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(profileSchema).handler(async ({ data, context }) => {
  const result = await context.supabase.from('profiles').update({ ...data, updated_at: new Date().toISOString() }).eq('id', context.userId)
  if (result.error) throw new Error('Your profile could not be saved.')
  return { success: true }
})