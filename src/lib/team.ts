import { z } from 'zod'

export const permissionKeys = ['organisation.edit', 'structure.manage', 'team.invite', 'team.manage', 'apps.manage', 'books.view', 'books.manage', 'books.post', 'books.approve', 'books.close'] as const
export const permissionLabels: Record<(typeof permissionKeys)[number], string> = {
  'organisation.edit': 'Edit organisation & KYC',
  'structure.manage': 'Manage entities, branches & departments',
  'team.invite': 'Invite team members',
  'team.manage': 'Change member roles & access',
  'apps.manage': 'Activate & deactivate applications',
  'books.view': 'View Books & financial reports',
  'books.manage': 'Manage Books drafts, customers & settings',
  'books.post': 'Post invoices, receipts & reversals',
  'books.approve': 'Approve Books entries & set approval limits',
  'books.close': 'Close & reopen accounting months',
}
export const roleSchema = z.object({ organisationId: z.string().uuid(), id: z.string().uuid().optional(), name: z.string().trim().min(2).max(80), permissions: z.array(z.enum(permissionKeys)) })
export const invitationSchema = z.object({ organisationId: z.string().uuid(), email: z.string().trim().toLowerCase().email().max(254), roleId: z.string().uuid() })
export const memberSchema = z.object({ organisationId: z.string().uuid(), memberId: z.string().uuid(), roleId: z.string().uuid(), active: z.boolean() })
export const receivedSchema = z.array(z.object({ id: z.string().uuid(), organisation_name: z.string(), role_name: z.string(), expires_at: z.string(), created_at: z.string() }))
export const membersSchema = z.array(z.object({ id: z.string().uuid(), user_id: z.string().uuid(), full_name: z.string(), email: z.string().nullable(), status: z.string(), role_name: z.string(), role_id: z.string().uuid().nullable(), is_owner: z.boolean() }))
export function canAssignRole(permissions: readonly string[], available: readonly string[], owner: boolean) {
  return owner || permissions.every(permission => available.includes(permission))
}