import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { applicationKeys } from './applications'

const appSchema = z.object({ organisationId: z.string().uuid(), app: z.enum(applicationKeys) })
/** Adds a released application to the signed-in member's own dashboard for one organisation. */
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
