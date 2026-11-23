import { z } from 'zod'

export const currencies = ['UGX', 'USD', 'EUR', 'GBP', 'KES', 'TZS', 'RWF'] as const
export const organisationSchema = z.object({ name: z.string().trim().min(2).max(120), industry: z.string().trim().min(1).max(120), currency: z.enum(currencies) })
export const structureSchema = z.object({ organisationId: z.string().uuid(), kind: z.enum(['entity', 'branch', 'department']), name: z.string().trim().min(2).max(120), parentId: z.string().uuid().optional(), currency: z.enum(currencies).default('UGX'), location: z.string().trim().max(200).default('') }).refine(value => value.kind !== 'branch' || Boolean(value.parentId), { message: 'Choose a legal entity', path: ['parentId'] })
export const profileSchema = z.object({ full_name: z.string().trim().min(2).max(120), telephone: z.string().max(40), job_title: z.string().max(120), time_zone: z.enum(['Africa/Kampala', 'Africa/Nairobi', 'UTC']), preferred_language: z.enum(['en', 'fr']) })
export const passwordSchema = z.string().min(12, 'Use at least 12 characters').regex(/[a-z]/, 'Add a lowercase letter').regex(/[A-Z]/, 'Add an uppercase letter').regex(/[0-9]/, 'Add a number')
export const scopeKey = (organisationId: string) => ['organisation', organisationId] as const
export function pageHead(title: string, description: string) {
  return { meta: [{ title: `${title} | Vermaak Enterprise Cloud` }, { name: 'description', content: description }, { property: 'og:title', content: `${title} | Vermaak Enterprise Cloud` }, { property: 'og:description', content: description }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }
}