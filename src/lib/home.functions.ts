import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { dashboardSchema, preferencesSchema, searchResultSchema, supportSchema } from './home'
import type { Json } from '@/integrations/supabase/types'

const scope = z.object({ organisationId: z.string().uuid() })
/** Home dashboard figures; the database returns only what this member is permitted to see. */
export const getDashboard = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator(scope).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('get_dashboard', { p_org: data.organisationId })
  if (result.error) throw new Error('Unable to load your dashboard. Please try again.')
  return dashboardSchema.parse(result.data)
})
export const searchWorkspace = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator(scope.extend({ query: z.string().trim().min(2).max(80) })).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('search_workspace', { p_org: data.organisationId, p_query: data.query })
  if (result.error) throw new Error('Search is unavailable. Please try again.')
  return searchResultSchema.parse(result.data)
})
export const getNotifications = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const [items, unread] = await Promise.all([
    context.supabase.from('notifications').select('id, kind, title, body, link, organisation_id, read_at, created_at').eq('user_id', context.userId).order('created_at', { ascending: false }).limit(30),
    context.supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', context.userId).is('read_at', null),
  ])
  if (items.error || unread.error) throw new Error('Unable to load notifications.')
  return { items: items.data, unread: unread.count ?? 0 }
})
export const markNotificationsRead = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ ids: z.array(z.string().uuid()).max(100).optional() })).handler(async ({ data, context }) => {
  const result = data.ids ? await context.supabase.rpc('mark_notifications_read', { p_ids: data.ids }) : await context.supabase.rpc('mark_notifications_read', { p_ids: null as unknown as string[] })
  if (result.error) throw new Error('Notifications could not be updated.')
  return { success: true }
})
/** Saves the member's own theme, last organisation, dashboard layout and notification choices. */
export const savePreferences = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(preferencesSchema).handler(async ({ data, context }) => {
  if (data.lastOrganisationId) {
    const member = await context.supabase.rpc('is_active_member', { org: data.lastOrganisationId })
    if (member.error || !member.data) throw new Error('You do not have access to this organisation.')
  }
  const changes: { theme?: string; last_organisation_id?: string; dashboard_layout?: NonNullable<Json>; notification_preferences?: NonNullable<Json> } = {}
  if (data.theme) changes.theme = data.theme
  if (data.lastOrganisationId) changes.last_organisation_id = data.lastOrganisationId
  if (data.dashboardLayout) changes.dashboard_layout = data.dashboardLayout
  if (data.notifications) changes.notification_preferences = data.notifications
  if (!Object.keys(changes).length) return { success: true }
  const result = await context.supabase.from('profiles').update(changes).eq('id', context.userId)
  if (result.error) throw new Error('Your preferences could not be saved.')
  return { success: true }
})
export const createSupportRequest = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(supportSchema).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('create_support_request', { p_org: (data.organisationId ?? null) as unknown as string, p_category: data.category, p_subject: data.subject, p_message: data.message })
  if (result.error) throw new Error(result.error.message.includes('many requests') ? result.error.message : 'Your message could not be sent. Please try again.')
  return { id: result.data }
})
export const getSupportRequests = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const result = await context.supabase.from('support_requests').select('id, category, subject, status, created_at').eq('user_id', context.userId).order('created_at', { ascending: false }).limit(20)
  if (result.error) throw new Error('Unable to load your support messages.')
  return result.data
})
