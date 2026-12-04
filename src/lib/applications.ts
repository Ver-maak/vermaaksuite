import { Contact, BookOpen, Receipt, FolderKanban, HardDrive, ClipboardList, Megaphone } from 'lucide-react'

export const applications = [
  { name: 'CRM', icon: Contact, detail: 'Customers and sales', category: 'Customer relationships' },
  { name: 'Books', icon: BookOpen, detail: 'Accounting and invoices', category: 'Finance', path: '/books' },
  { name: 'Expense', icon: Receipt, detail: 'Claims and approvals', category: 'Finance' },
  { name: 'Projects', icon: FolderKanban, detail: 'Tasks and timesheets', category: 'Work management' },
  { name: 'Drive', icon: HardDrive, detail: 'Private file storage', category: 'Collaboration' },
  { name: 'Forms', icon: ClipboardList, detail: 'Data collection', category: 'Collaboration' },
  { name: 'Campaigns', icon: Megaphone, detail: 'Email and SMS marketing', category: 'Customer relationships' },
] as const