import { describe, expect, it } from 'vitest'
import { canAssignRole, invitationSchema, permissionKeys, roleSchema } from '@/lib/team'
import { emptyKyc, kycSchema } from '@/lib/kyc'
import { scopeKey } from '@/lib/platform'

const organisationId = '00000000-0000-4000-8000-000000000001'
const roleId = '00000000-0000-4000-8000-000000000002'
describe('Organisation permissions and invitations', () => {
  it('limits configurable permissions to organisation scope', () => {
    expect(permissionKeys).toEqual(['organisation.edit', 'structure.manage', 'team.invite', 'team.manage', 'apps.manage', 'books.view', 'books.manage', 'books.post', 'books.approve', 'books.close'])
    expect(roleSchema.safeParse({ organisationId, name: 'Manager', permissions: ['global.admin'] }).success).toBe(false)
  })
  it('prevents granting permissions the inviter does not have', () => {
    expect(canAssignRole(['team.manage'], ['team.invite'], false)).toBe(false)
    expect(canAssignRole(['structure.manage'], ['team.invite', 'structure.manage'], false)).toBe(true)
  })
  it('allows the organisation owner to assign any defined role', () => {
    expect(canAssignRole(['team.manage', 'organisation.edit'], [], true)).toBe(true)
  })
  it('binds an invitation to a valid recipient and organisation role', () => {
    expect(invitationSchema.parse({ organisationId, roleId, email: ' Person@Example.com ' }).email).toBe('person@example.com')
    expect(invitationSchema.safeParse({ organisationId, roleId, email: 'not-an-email' }).success).toBe(false)
    expect(invitationSchema.safeParse({ organisationId: '', roleId, email: 'person@example.com' }).success).toBe(false)
  })
  it('separates team and KYC cache scopes between organisations', () => {
    expect([...scopeKey('first'), 'team']).not.toEqual([...scopeKey('second'), 'team'])
    expect([...scopeKey('first'), 'kyc']).not.toEqual([...scopeKey('second'), 'kyc'])
  })
})
describe('Organisation KYC', () => {
  it('allows incomplete drafts without claiming a declaration', () => {
    expect(kycSchema.parse({ organisationId, details: emptyKyc, declare: false }).declare).toBe(false)
  })
  it('requires business identity, address and contacts for self-declaration', () => {
    expect(kycSchema.safeParse({ organisationId, details: emptyKyc, declare: true }).success).toBe(false)
    expect(kycSchema.safeParse({ organisationId, declare: true, details: { ...emptyKyc, legal_name: 'Test Company', business_type: 'Limited company', registered_address: '1 Test Road', city: 'Kampala', contact_name: 'Test Contact', contact_email: 'contact@example.com', contact_phone: '+256700000000' } }).success).toBe(true)
  })
  it('rejects impossible incorporation dates and unsafe website schemes', () => {
    expect(kycSchema.safeParse({ organisationId, declare: false, details: { ...emptyKyc, incorporation_date: '2026-02-31' } }).success).toBe(false)
    expect(kycSchema.safeParse({ organisationId, declare: false, details: { ...emptyKyc, website: 'javascript:alert(1)' } }).success).toBe(false)
  })
})