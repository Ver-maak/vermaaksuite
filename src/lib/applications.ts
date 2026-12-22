import { Contact, BookOpen, Receipt, FolderKanban, HardDrive, ClipboardList, Megaphone } from 'lucide-react'

export const applications = [
  { key: 'crm', name: 'CRM', icon: Contact, detail: 'Customers and sales', category: 'Customer relationships' },
  { key: 'books', name: 'Books', icon: BookOpen, detail: 'Accounting and invoices', category: 'Finance', path: '/books' },
  { key: 'expense', name: 'Expense', icon: Receipt, detail: 'Claims and approvals', category: 'Finance' },
  { key: 'projects', name: 'Projects', icon: FolderKanban, detail: 'Tasks and timesheets', category: 'Work management' },
  { key: 'drive', name: 'Drive', icon: HardDrive, detail: 'Private file storage', category: 'Collaboration' },
  { key: 'forms', name: 'Forms', icon: ClipboardList, detail: 'Data collection', category: 'Collaboration' },
  { key: 'campaigns', name: 'Campaigns', icon: Megaphone, detail: 'Email and SMS marketing', category: 'Customer relationships' },
] as const
export const applicationKeys = ['crm', 'books', 'expense', 'projects', 'drive', 'forms', 'campaigns'] as const
export type ApplicationKey = (typeof applicationKeys)[number]
/** Released applications a member has added to their own dashboard, in their chosen order. */
export type ReleasedApplication = Extract<(typeof applications)[number], { path: string }>
export const isReleased = (app: (typeof applications)[number]): app is ReleasedApplication => 'path' in app
export function addedApplications(rows: readonly { organisation_id: string; app_key: string; position: number }[], organisationId: string): ReleasedApplication[] {
  const mine = rows.filter(row => row.organisation_id === organisationId).sort((a, b) => a.position - b.position)
  return mine.flatMap(row => applications.filter(isReleased).filter(app => app.key === row.app_key))
}
export const isAdded = (rows: readonly { organisation_id: string; app_key: string }[], organisationId: string, key: string) => rows.some(row => row.organisation_id === organisationId && row.app_key === key)
