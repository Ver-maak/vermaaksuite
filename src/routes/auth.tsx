import { createFileRoute } from '@tanstack/react-router'
import { AuthScreen } from '@/components/auth-screen'
import { pageHead } from '@/lib/platform'
export const Route = createFileRoute('/auth')({ head: () => pageHead('Sign in', 'Securely access your Vermaak organisation workspace.'), component: AuthScreen })