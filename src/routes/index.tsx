import { createFileRoute } from '@tanstack/react-router'
import { AuthScreen } from '@/components/auth-screen'
import { pageHead } from '@/lib/platform'
export const Route = createFileRoute('/')({ head: () => pageHead('Welcome', 'Vermaak Enterprise Cloud — one secure workspace for your organisation.'), component: AuthScreen })
