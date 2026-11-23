import { describe, expect, it } from 'vitest'
import { currencies, organisationSchema, structureSchema, scopeKey, passwordSchema } from '@/lib/platform'
describe('Foundation rules', () => {
  it('includes the seven specified initial currencies', () => { expect(currencies).toEqual(['UGX','USD','EUR','GBP','KES','TZS','RWF']) })
  it('supports UGX organisation creation', () => { expect(organisationSchema.parse({ name:'Vermaak Demo Enterprise', industry:'Consulting', currency:'UGX' }).currency).toBe('UGX') })
  it('rejects unsupported functional currencies', () => { expect(organisationSchema.safeParse({ name:'Vermaak', industry:'Consulting', currency:'BTC' }).success).toBe(false) })
  it('requires a legal entity parent for branches', () => { expect(structureSchema.safeParse({ organisationId:'00000000-0000-4000-8000-000000000001', kind:'branch', name:'Kampala' }).success).toBe(false) })
  it('allows organisation-wide departments', () => { expect(structureSchema.safeParse({ organisationId:'00000000-0000-4000-8000-000000000001', kind:'department', name:'Finance' }).success).toBe(true) })
  it('separates cache keys by organisation', () => { expect(scopeKey('org-a')).not.toEqual(scopeKey('org-b')) })
  it('requires strong account passwords', () => { expect(passwordSchema.safeParse('short').success).toBe(false); expect(passwordSchema.safeParse('StrongPassword2026').success).toBe(true) })
})