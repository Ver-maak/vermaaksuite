import { z } from 'zod'

const text = (max: number) => z.string().trim().max(max)
export const kycDetailsSchema = z.object({
  legal_name: text(120), trading_name: text(120), business_type: text(80), registration_number: text(120), tax_id: text(120),
  incorporation_date: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => { const date = new Date(value); return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value }, 'Enter a valid date')]),
  registered_address: text(500), city: text(120), country: text(120),
  website: z.union([z.literal(''), z.string().trim().url().max(300).refine(value => /^https?:\/\//.test(value), 'Use an http or https website')]),
  contact_name: text(120), contact_email: z.union([z.literal(''), z.string().trim().email().max(254)]), contact_phone: text(40),
  business_description: text(2000), beneficial_owners: text(2000),
})
export const kycSchema = z.object({ organisationId: z.string().uuid(), details: kycDetailsSchema, declare: z.boolean() }).superRefine((value, ctx) => {
  if (!value.declare) return
  for (const field of ['legal_name', 'business_type', 'registered_address', 'city', 'country', 'contact_name', 'contact_email', 'contact_phone'] as const) {
    if (!value.details[field]) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Complete business and contact details before declaring.', path: ['details', field] })
  }
})
export type KycDetails = z.infer<typeof kycDetailsSchema>
export const emptyKyc: KycDetails = { legal_name: '', trading_name: '', business_type: '', registration_number: '', tax_id: '', incorporation_date: '', registered_address: '', city: '', country: 'Uganda', website: '', contact_name: '', contact_email: '', contact_phone: '', business_description: '', beneficial_owners: '' }