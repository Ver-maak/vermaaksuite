import { describe, expect, it } from 'vitest'
import { addedApplications, appAction, canOpenApp, moveItem, type AppState } from '@/lib/applications'
import { attentionItems, readLayout, readNotificationPreferences, supportSchema, widgetKeys } from '@/lib/home'
import { permissionKeys } from '@/lib/team'

const org = '00000000-0000-4000-8000-000000000001'
const state = (changes: Partial<AppState>): AppState => ({ key: 'books', released: true, active: true, permitted: true, added: true, requested: false, ...changes })

describe('Application activation', () => {
  it('opens an app only when it is released, activated, permitted and added', () => {
    expect(canOpenApp(state({}))).toBe(true)
    expect(canOpenApp(state({ released: false }))).toBe(false)
    expect(canOpenApp(state({ active: false }))).toBe(false)
    expect(canOpenApp(state({ permitted: false }))).toBe(false)
    expect(canOpenApp(state({ added: false }))).toBe(false)
    expect(canOpenApp(undefined)).toBe(false)
  })
  it('lets an application manager activate, and other members request', () => {
    expect(appAction(state({ active: false, added: false }), true)).toBe('activate')
    expect(appAction(state({ active: false, added: false }), false)).toBe('request')
    expect(appAction(state({ active: false, added: false, requested: true }), false)).toBe('requested')
  })
  it('lets members add an app already activated for them, but not without permission', () => {
    expect(appAction(state({ added: false }), false)).toBe('add')
    expect(appAction(state({ added: false, permitted: false }), false)).toBe('no-permission')
  })
  it('never offers adding a coming-soon app, only a notify request', () => {
    expect(appAction(state({ key: 'crm', released: false, active: false, added: false }), true)).toBe('notify')
    expect(appAction(state({ key: 'crm', released: false, requested: true }), false)).toBe('notify-requested')
  })
  it('hides an added app from the sidebar once the organisation deactivates it', () => {
    const rows = [{ organisation_id: org, app_key: 'books', position: 0 }]
    expect(addedApplications(rows, org, [{ organisation_id: org, app_key: 'books', status: 'active' }]).map(app => app.key)).toEqual(['books'])
    expect(addedApplications(rows, org, [{ organisation_id: org, app_key: 'books', status: 'inactive' }])).toEqual([])
    expect(addedApplications(rows, org, [])).toEqual([])
  })
  it('includes a manage-applications permission', () => {
    expect(permissionKeys).toContain('apps.manage')
  })
})
describe('Dashboard', () => {
  it('reorders items one step and ignores moves past either end', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    expect(moveItem(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
    expect(moveItem(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c'])
  })
  it('keeps a saved widget order, drops unknown widgets and appends new ones', () => {
    const layout = readLayout({ order: ['money', 'bogus', 'apps'], hidden: ['activity', 'bogus'] })
    expect(layout.order.slice(0, 2)).toEqual(['money', 'apps'])
    expect([...layout.order].sort()).toEqual([...widgetKeys].sort())
    expect(layout.hidden).toEqual(['activity'])
    expect(readLayout(null).order).toEqual([...widgetKeys])
  })
  it('lists only what needs attention', () => {
    const money = (value: number) => `UGX ${value}`
    expect(attentionItems({ appRequests: 0, invitations: 0, overdueInvoices: { count: 0, amount: 0 } }, money)).toEqual([])
    const items = attentionItems({ appRequests: 1, invitations: 0, overdueInvoices: { count: 2, amount: 5000 }, billsDue: { count: 1, amount: 300 }, unreconciledStatements: 3 }, money)
    expect(items.map(item => item.key)).toEqual(['overdue', 'bills', 'statements', 'requests'])
    expect(items[0]?.label).toBe('2 overdue invoices')
    expect(items[0]?.detail).toContain('UGX 5000')
    expect(items[1]?.label).toBe('1 bill due')
  })
  it('treats notifications as on unless switched off', () => {
    expect(readNotificationPreferences({})).toEqual({ apps: true, team: true })
    expect(readNotificationPreferences({ apps: false })).toEqual({ apps: false, team: true })
  })
  it('requires a subject and a real message for support', () => {
    expect(supportSchema.safeParse({ category: 'question', subject: 'Hi', message: 'short' }).success).toBe(false)
    expect(supportSchema.safeParse({ category: 'problem', subject: 'Invoice total', message: 'The invoice total looks wrong to me.' }).success).toBe(true)
  })
})
