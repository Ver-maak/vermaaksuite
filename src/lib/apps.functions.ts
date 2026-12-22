import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { applicationKeys } from './applications'

const scope = z.object({ organisationId: z.string().uuid() })
const appSchema = scope.extend({ app: z.enum(applicationKeys) })
const librarySchema = z.object({
  canManage: z.boolean(),
  apps: z.array(z.object({ key: z.string(), released: z.boolean(), active: z.boolean(), permitted: z.boolean(), added: z.boolean(), requested: z.boolean(), members: z.number().nullable().optional() })),
  requests: z.array(z.object({ id: z.string(), app: z.string(), name: z.string(), createdAt: z.string() })),
})
/** Each application's state for this organisation and member, plus open activation requests for managers. */
export const getAppLibrary = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator(scope).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('get_app_library', { p_org: data.organisationId })
  if (result.error) throw new Error('Unable to load your applications. Please try again.')
  return librarySchema.parse(result.data)
})
/** Adds a released, activated application to the signed-in member's own dashboard. */
export const addDashboardApp = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(appSchema).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('add_dashboard_app', { p_org: data.organisationId, p_app: data.app })
  if (result.error) throw new Error(result.error.message)
  return { success: true }
})
/** Removes an application from the signed-in member's dashboard only; organisation data is kept. */
export const removeDashboardApp = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(appSchema).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('remove_dashboard_app', { p_org: data.organisationId, p_app: data.app })
  if (result.error) throw new Error(result.error.message)
  return { success: true }
})
/** Activates an application for the whole organisation and adds it to the manager's own dashboard. */
export const activateApp = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(appSchema).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('activate_organisation_app', { p_org: data.organisationId, p_app: data.app })
  if (result.error) throw new Error(result.error.message)
  return { success: true }
})
/** Blocks an application for everyone in the organisation; its records are kept. */
export const deactivateApp = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(appSchema).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('deactivate_organisation_app', { p_org: data.organisationId, p_app: data.app })
  if (result.error) throw new Error(result.error.message)
  return { success: true }
})
/** Asks for activation of a released application, or to be told when a coming-soon one is ready. */
export const requestApp = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(appSchema).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('request_app', { p_org: data.organisationId, p_app: data.app })
  if (result.error) throw new Error(result.error.message)
  return { kind: result.data === 'notify' ? ('notify' as const) : ('activation' as const) }
})
export const closeAppRequest = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ requestId: z.string().uuid() })).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('close_app_request', { p_request: data.requestId })
  if (result.error) throw new Error(result.error.message)
  return { success: true }
})
export const reorderDashboardApps = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(scope.extend({ apps: z.array(z.enum(applicationKeys)).max(20) })).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('reorder_dashboard_apps', { p_org: data.organisationId, p_apps: data.apps })
  if (result.error) throw new Error(result.error.message)
  return { success: true }
})
