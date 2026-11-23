import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { supabase } from '@/integrations/supabase/client'
import { passwordSchema, pageHead } from '@/lib/platform'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Brand } from '@/components/brand'
export const Route = createFileRoute('/reset-password')({ head: () => pageHead('Reset password', 'Set a new password using your secure Vermaak recovery link.'), component: ResetPassword })
function ResetPassword() {
  const [recovery, setRecovery] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [message, setMessage] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery') setRecovery(true)
    const { data } = supabase.auth.onAuthStateChange(event => { if (event === 'PASSWORD_RECOVERY') setRecovery(true) })
    return () => data.subscription.unsubscribe()
  }, [])
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setMessage(''); const checked = passwordSchema.safeParse(password)
    if (!checked.success) { setMessage(checked.error.issues[0]?.message ?? 'Use a stronger password'); return }
    if (password !== confirm) { setMessage('Passwords do not match.'); return }
    if (!recovery) return
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false); if (error) setMessage(error.message); else { setDone(true); await supabase.auth.signOut() }
  }
  return <main className="recovery-page"><Brand/><section><h1>{done ? 'Password updated' : 'Set a new password'}</h1>{done ? <p>Your new password is ready. Sign in to continue.</p> : recovery ? <form className="platform-form" onSubmit={submit}><label>New password<Input type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required/></label><label>Confirm password<Input type="password" value={confirm} onChange={e => setConfirm(e.target.value)} required/></label>{message && <p role="alert" className="form-error">{message}</p>}<Button disabled={busy}>Update password</Button></form> : <p>Open the secure link in your password reset email. If it has expired, request a new one.</p>}<Button variant="link" asChild><Link to="/auth">Back to sign in</Link></Button></section></main>
}