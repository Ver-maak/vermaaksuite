import { Contact, BookOpen, Receipt, FolderKanban, HardDrive, ClipboardList, Megaphone } from 'lucide-react'

export const applications = [
  { key: 'crm', name: 'CRM', icon: Contact, detail: 'Customers and sales', category: 'Customer relationships', description: 'Keep leads, contacts and deals in one place and follow every sale from first call to signed contract.' },
  { key: 'books', name: 'Books', icon: BookOpen, detail: 'Accounting and invoices', category: 'Finance', path: '/books', description: 'Send invoices, record payments and supplier bills, reconcile bank statements and read your profit and loss and balance sheet.' },
  { key: 'expense', name: 'Expense', icon: Receipt, detail: 'Claims and approvals', category: 'Finance', description: 'Staff submit expense claims with receipts and managers approve them before they are paid.' },
  { key: 'projects', name: 'Projects', icon: FolderKanban, detail: 'Tasks and timesheets', category: 'Work management', description: 'Plan work, assign tasks, record time and see how each project is progressing.' },
  { key: 'drive', name: 'Drive', icon: HardDrive, detail: 'Private file storage', category: 'Collaboration', description: 'Store and share company documents privately with the right people.' },
  { key: 'forms', name: 'Forms', icon: ClipboardList, detail: 'Data collection', category: 'Collaboration', description: 'Build forms and surveys and collect the answers in one place.' },
  { key: 'campaigns', name: 'Campaigns', icon: Megaphone, detail: 'Email and SMS marketing', category: 'Customer relationships', description: 'Send email and SMS campaigns to your contacts and see who responded.' },
] as const
export const applicationKeys = ['crm', 'books', 'expense', 'projects', 'drive', 'forms', 'campaigns'] as const
export type ApplicationKey = (typeof applicationKeys)[number]
export type Application = (typeof applications)[number]
export const applicationCategories = ['Finance', 'Customer relationships', 'Work management', 'Collaboration'] as const
/** Released applications a member has added to their own dashboard, in their chosen order. */
export type ReleasedApplication = Extract<Application, { path: string }>
export const isReleased = (app: Application): app is ReleasedApplication => 'path' in app
type DashboardRow = { organisation_id: string; app_key: string; position: number }
type OrganisationAppRow = { organisation_id: string; app_key: string; status: string }
/** Apps shown in the sidebar, launcher and dashboard: added by the member and still active for the organisation. */
export function addedApplications(rows: readonly DashboardRow[], organisationId: string, organisationApps?: readonly OrganisationAppRow[]): ReleasedApplication[] {
  const mine = rows.filter(row => row.organisation_id === organisationId).sort((a, b) => a.position - b.position)
  const active = (key: string) => !organisationApps || organisationApps.some(row => row.organisation_id === organisationId && row.app_key === key && row.status === 'active')
  return mine.flatMap(row => applications.filter(isReleased).filter(app => app.key === row.app_key && active(app.key)))
}
export const isAdded = (rows: readonly { organisation_id: string; app_key: string }[], organisationId: string, key: string) => rows.some(row => row.organisation_id === organisationId && row.app_key === key)

/** What the organisation and the signed-in member have done with one application. */
export type AppState = { key: string; released: boolean; active: boolean; permitted: boolean; added: boolean; requested: boolean; members?: number | null | undefined }
export type AppAction = 'open' | 'add' | 'activate' | 'request' | 'requested' | 'no-permission' | 'notify' | 'notify-requested'
/**
 * The single action a member is offered for an application. An app opens only when it is
 * released, activated for the organisation, permitted for the member and added by them.
 */
export function appAction(state: AppState, canManage: boolean): AppAction {
  if (!state.released) return state.requested ? 'notify-requested' : 'notify'
  if (!state.active) return canManage ? 'activate' : state.requested ? 'requested' : 'request'
  if (!state.permitted) return 'no-permission'
  return state.added ? 'open' : 'add'
}
export const canOpenApp = (state: AppState | undefined) => Boolean(state && appAction(state, false) === 'open')
/** Moves one item a step left or right; used for the member's own app and widget order. */
export function moveItem<T>(items: readonly T[], index: number, step: -1 | 1): T[] {
  const target = index + step
  const next = [...items]
  const item = next[index]
  const other = next[target]
  if (item === undefined || other === undefined) return next
  next[index] = other
  next[target] = item
  return next
}
