import { z } from 'zod'

export const widgetKeys = ['apps', 'quick', 'attention', 'money', 'checklist', 'activity', 'structure'] as const
export type WidgetKey = (typeof widgetKeys)[number]
export const widgetLabels: Record<WidgetKey, string> = { apps: 'Your applications', quick: 'Quick actions', attention: 'Needs attention', money: 'Money summary', checklist: 'Setup checklist', activity: 'Recent activity', structure: 'Organisation at a glance' }
export const layoutSchema = z.object({ order: z.array(z.enum(widgetKeys)).max(20), hidden: z.array(z.enum(widgetKeys)).max(20) })
export type DashboardLayout = z.infer<typeof layoutSchema>
/** The member's widget order with unknown keys dropped and new widgets appended, plus what they hid. */
export function readLayout(value: unknown): DashboardLayout {
  const raw = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const pick = (list: unknown) => (Array.isArray(list) ? widgetKeys.filter(key => list.includes(key)) : [])
  const stored = Array.isArray(raw['order']) ? (raw['order'] as unknown[]).filter((key): key is WidgetKey => widgetKeys.some(item => item === key)) : []
  const order = [...new Set(stored), ...widgetKeys.filter(key => !stored.includes(key))]
  return { order, hidden: pick(raw['hidden']) }
}
export const notificationKinds = ['apps', 'team'] as const
export const notificationLabels: Record<(typeof notificationKinds)[number], { title: string; detail: string }> = {
  apps: { title: 'Applications', detail: 'Activation requests, approvals and applications being switched off.' },
  team: { title: 'Team', detail: 'Invitations you receive and people who accept yours.' },
}
export function readNotificationPreferences(value: unknown): Record<(typeof notificationKinds)[number], boolean> {
  const raw = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  return { apps: raw['apps'] !== false, team: raw['team'] !== false }
}
export const preferencesSchema = z.object({
  theme: z.enum(['light', 'dark']).optional(),
  lastOrganisationId: z.string().uuid().optional(),
  dashboardLayout: layoutSchema.optional(),
  notifications: z.object({ apps: z.boolean(), team: z.boolean() }).optional(),
})
export const supportCategories = [['question', 'A question'], ['problem', 'Something is not working'], ['account', 'My account or access'], ['billing', 'Plans and billing'], ['idea', 'An idea or request']] as const
export const supportSchema = z.object({
  organisationId: z.string().uuid().optional(),
  category: z.enum(['question', 'problem', 'account', 'billing', 'idea'], { message: 'Choose what this is about' }),
  subject: z.string().trim().min(3, 'Add a short subject').max(160, 'Keep the subject under 160 characters'),
  message: z.string().trim().min(10, 'Describe what you need in at least 10 characters').max(4000, 'Keep the message under 4,000 characters'),
})
const count = z.object({ count: z.number(), amount: z.number() })
export const dashboardSchema = z.object({
  books: z.boolean(), booksManage: z.boolean(), booksPost: z.boolean(), canInvite: z.boolean(), today: z.string(),
  money: z.array(z.object({ currency: z.string(), cash: z.number(), receivables: z.number(), payables: z.number(), profit: z.number() })),
  attention: z.object({ overdueInvoices: count.optional(), billsDue: count.optional(), ordersToApprove: z.number().optional(), unreconciledStatements: z.number().optional(), draftInvoices: z.number().optional(), appRequests: z.number(), invitations: z.number() }),
  activity: z.array(z.object({ id: z.string(), area: z.string(), title: z.string(), detail: z.string(), at: z.string() })),
  checklist: z.array(z.object({ key: z.string(), done: z.boolean() })),
})
export type DashboardData = z.infer<typeof dashboardSchema>
export const searchResultSchema = z.array(z.object({ type: z.enum(['member', 'customer', 'supplier', 'invoice', 'bill']), id: z.string(), title: z.string(), detail: z.string(), entity: z.string().optional() }))
export type SearchResult = z.infer<typeof searchResultSchema>[number]
export type AttentionItem = { key: string; label: string; detail: string; section: 'sales' | 'purchases' | 'banking' | 'applications' | 'team' }
const plural = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`
/** The "Needs attention" list: only items with something to do, in a fixed priority order. */
export function attentionItems(attention: DashboardData['attention'], money: (value: number) => string): AttentionItem[] {
  const items: AttentionItem[] = []
  const overdue = attention.overdueInvoices
  if (overdue && overdue.count > 0) items.push({ key: 'overdue', label: plural(overdue.count, 'overdue invoice', 'overdue invoices'), detail: `${money(overdue.amount)} still owed to you`, section: 'sales' })
  const bills = attention.billsDue
  if (bills && bills.count > 0) items.push({ key: 'bills', label: plural(bills.count, 'bill due', 'bills due'), detail: `${money(bills.amount)} to pay within 7 days or already late`, section: 'purchases' })
  if (attention.ordersToApprove) items.push({ key: 'orders', label: plural(attention.ordersToApprove, 'purchase order to approve', 'purchase orders to approve'), detail: 'Waiting for approval', section: 'purchases' })
  if (attention.unreconciledStatements) items.push({ key: 'statements', label: plural(attention.unreconciledStatements, 'bank statement to reconcile', 'bank statements to reconcile'), detail: 'Imported but not yet reconciled', section: 'banking' })
  if (attention.draftInvoices) items.push({ key: 'drafts', label: plural(attention.draftInvoices, 'draft invoice', 'draft invoices'), detail: 'Saved but not yet sent to the ledger', section: 'sales' })
  if (attention.appRequests) items.push({ key: 'requests', label: plural(attention.appRequests, 'application request', 'application requests'), detail: 'Members are waiting for an application', section: 'applications' })
  if (attention.invitations) items.push({ key: 'invitations', label: plural(attention.invitations, 'invitation for you', 'invitations for you'), detail: 'Accept or decline in Team & access', section: 'team' })
  return items
}
export const checklistLabels: Record<string, { title: string; detail: string; to: '/workspace' | '/organisation-kyc' | '/team' | '/applications' | '/books' }> = {
  organisation: { title: 'Create your organisation', detail: 'Your business identity and first legal entity', to: '/workspace' },
  kyc: { title: 'Complete organisation details', detail: 'Business identity, address and contacts', to: '/organisation-kyc' },
  team: { title: 'Invite your team', detail: 'Add the people who work with you', to: '/team' },
  booksAdded: { title: 'Add Books', detail: 'Activate accounting and add it to your workspace', to: '/applications' },
  booksSetup: { title: 'Set up Books', detail: 'Financial year and chart of accounts', to: '/books' },
  customer: { title: 'Add your first customer', detail: 'Someone you will invoice', to: '/books' },
  invoice: { title: 'Send your first invoice', detail: 'Create and post an invoice', to: '/books' },
}
