import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { kycSchema } from './kyc'

export const getKyc = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ organisationId: z.string().uuid() })).handler(async ({ data, context }) => {
  const allowed = await context.supabase.rpc('has_organisation_permission', { org: data.organisationId, permission: 'organisation.edit' })
  if (allowed.error || !allowed.data) throw new Error('You need organisation editing permission to view KYC details.')
  const result = await context.supabase.from('organisation_kyc').select('*').eq('organisation_id', data.organisationId).maybeSingle()
  if (result.error) throw new Error('Unable to load organisation details.')
  return result.data
})
export const saveKyc = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(kycSchema).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('save_organisation_kyc', { p_org: data.organisationId, p_details: data.details, p_declare: data.declare })
  if (result.error) throw new Error('Organisation details could not be saved. Check your permissions and required fields.')
  return { success: true }
})