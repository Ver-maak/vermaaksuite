import { createFileRoute } from '@tanstack/react-router'
import { AuthScreen } from '@/components/auth-screen'
import { pageHead } from '@/lib/platform'

export const Route = createFileRoute('/invite')({
  head: () => pageHead('Team invitation', 'Sign in with your invited email to accept a Vermaak organisation invitation.'),
  component: () => <AuthScreen destination="/team"/>,
})