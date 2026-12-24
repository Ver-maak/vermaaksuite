import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { supabase } from '@/integrations/supabase/client'
import { lovable } from '@/integrations/lovable'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Brand } from './brand'
import { ArrowRight, ShieldCheck, Eye, EyeOff, Mail, Users, ChartNoAxesCombined, BookOpen, Receipt, FolderKanban, Folder, FileInput, CircleCheck, LoaderCircle } from 'lucide-react'
import { passwordSchema } from '@/lib/platform'
import { useFormErrors } from '@/hooks/use-form-errors'
import { z } from 'zod'
import { clearSignInDestination, signInDestination, type SignInDestination } from '@/lib/auth-destination'

const signUpSchema = z.object({ name: z.string().trim().min(2, 'Enter your full name').max(120), email: z.string().trim().email(), password: passwordSchema })
const emailSchema = z.object({ email: z.string().trim().email() })
const signInSchema = z.object({ email: z.string().trim().email(), password: z.string().min(1, 'Enter your password') })

const apps = [{ icon: Users, name: 'CRM' }, { icon: ChartNoAxesCombined, name: 'Campaigns' }, { icon: BookOpen, name: 'Books' }, { icon: Receipt, name: 'Expense' }, { icon: FolderKanban, name: 'Projects' }, { icon: Folder, name: 'Drive' }, { icon: FileInput, name: 'Forms' }]
export function AuthScreen({ destination = '/workspace' }: { destination?: '/workspace' | '/team' }) {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fe = useFormErrors()
  const [notice, setNotice] = useState('')
  const [returnTo, setReturnTo] = useState<SignInDestination>(destination)
  const requestedDestination = () => {
    try { return signInDestination(destination, window.sessionStorage) } catch { return destination }
  }
  useEffect(() => {
    let target: SignInDestination = destination
    try { target = signInDestination(destination, window.sessionStorage) } catch { /* Optional navigation hint. */ }
    setReturnTo(target)
    void supabase.auth.getUser().then(({ data }) => { if (data.user) void navigate({ to: target, replace: true }) })
  }, [navigate, destination])
  async function finishSignIn() {
    const target = requestedDestination()
    try { clearSignInDestination(window.sessionStorage) } catch { /* Storage may be blocked. */ }
    await navigate({ to: target, replace: true })
  }
  const changeMode = (next: typeof mode) => { setMode(next); setError(''); fe.clear(); setNotice('') }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError(''); setNotice('')
    if (!(mode === 'signup' ? fe.check(signUpSchema, { name, email, password }) : mode === 'signin' ? fe.check(signInSchema, { email, password }) : fe.check(emailSchema, { email }))) return
    setBusy(true)
    try {
      if (mode === 'signup') {
        const result = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: destination === '/team' ? `${window.location.origin}/invite` : window.location.origin, data: { full_name: name.trim() } } })
        if (result.error) throw result.error
        if (result.data.session) await finishSignIn()
        else setNotice('Check your email to confirm your account, then sign in.')
      } else if (mode === 'forgot') {
        const result = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` })
        if (result.error) throw result.error
        setNotice('If an account exists for this email, you’ll receive a password reset link.')
      } else {
        const result = await supabase.auth.signInWithPassword({ email, password })
        if (result.error) throw result.error
        await finishSignIn()
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to continue. Please try again.') } finally { setBusy(false) }
  }
  async function social(provider: 'google' | 'microsoft') {
    setError(''); setBusy(true)
    try {
      // Google and Microsoft sign-in is served by Lovable hosting; elsewhere the address does not exist.
      const probe = await fetch('/~oauth/initiate', { method: 'HEAD', redirect: 'manual' }).catch(() => null)
      if (probe?.status === 404) throw new Error(`${provider === 'google' ? 'Google' : 'Microsoft'} sign-in is not available at this web address. Please sign in with your email and password instead.`)
      const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: destination === '/team' ? `${window.location.origin}/invite` : window.location.origin }); if (result.error) throw new Error(result.error.message); if (!result.redirected) await finishSignIn() } catch (cause) { setError(cause instanceof Error ? cause.message : 'Sign-in could not be completed.') } finally { setBusy(false) }
  }
  return <main className="auth-page">
    <section className="auth-brand-panel">
      <Brand />
      <div className="auth-brand-content"><span className="eyebrow">THE VERMAAK WORKSPACE</span><h1>Vermaak<br />Enterprise Cloud<span className="brand-dot">.</span></h1><p>Your people. Your business.<br />One connected workspace.</p>
        <div className="auth-app-information"><p>Books is available. Other applications are coming soon.</p><ul aria-label="Vermaak applications">{apps.map(({ icon: Icon, name: label }) => <li key={label}><Icon aria-hidden="true" /><span>{label}</span><small>{label === 'Books' ? 'Available' : 'Coming soon'}</small></li>)}</ul></div>
        <div className="connection-art" aria-hidden="true"><div className="connection-line"/><div className="connection-core"><Brand compact /></div><div className="app-orbit">{apps.map(({ icon: Icon, name: label }) => <div key={label}><Icon /><span>{label}</span></div>)}</div></div>
      </div>
      <div className="auth-brand-footer"><ShieldCheck size={18}/><span>Built for business. Designed for trust.</span></div>
    </section>
    <section className="auth-form-panel">
      <div className="auth-topline"><span>New to Vermaak?</span><Button variant="link" onClick={() => changeMode(mode === 'signup' ? 'signin' : 'signup')}>{mode === 'signup' ? 'Sign in' : 'Create an account'} <ArrowRight /></Button></div>
      <div className="auth-form-wrap"><div className="auth-kicker"><span /> YOUR ENTERPRISE STARTS HERE</div><h2>{mode === 'signin' ? 'Welcome back' : mode === 'signup' ? 'Create your account' : 'Reset your password'}</h2><p className="auth-subtitle">{mode === 'signin' ? 'Sign in to your Vermaak workspace.' : mode === 'signup' ? 'Start with your account. Make room for your organisation.' : 'We’ll email you a secure link to get back in.'}</p>
        {mode !== 'forgot' && <><div className="social-buttons"><Button variant="outline" disabled={busy} onClick={() => social('google')}><svg aria-hidden="true" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>Continue with Google</Button><Button variant="outline" disabled={busy} onClick={() => social('microsoft')}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 2h9v9H2zM13 2h9v9h-9zM2 13h9v9H2zM13 13h9v9h-9z" fill="currentColor"/></svg>Continue with Microsoft</Button></div><div className="auth-divider"><span>or continue with email</span></div></>}
        {returnTo === '/admin' && <p className="form-notice" role="status">Sign in with your approved staff account to continue to the operations area. Two-step sign-in is still required.</p>}
        <form onSubmit={submit} className="platform-form" noValidate>{mode === 'signup' && <label>Full name<Input {...fe.field("name")} value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" autoComplete="name" required maxLength={120}/>{fe.error("name")}</label>}<label>Email address<Input type="email" {...fe.field("email")} value={email} onChange={e => setEmail(e.target.value)} placeholder="you@organisation.com" autoComplete="email" required maxLength={255}/>{fe.error("email")}</label>
        {mode !== 'forgot' && <label><span className="field-label">Password{mode === 'signin' && <Button type="button" variant="link" onClick={() => changeMode('forgot')}>Forgot password?</Button>}</span><div className="password-field"><Input type={visible ? 'text' : 'password'} {...fe.field("password")} value={password} onChange={e => setPassword(e.target.value)} placeholder={mode === 'signup' ? 'At least 12 characters' : 'Enter your password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required/><Button variant="ghost" size="icon" type="button" title={visible ? 'Hide password' : 'Show password'} aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff/> : <Eye/>}</Button></div>{mode === 'signup' && <small className="text-muted-foreground">12+ characters with uppercase, lowercase and a number.</small>}{fe.error("password")}</label>}
        {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="form-notice" role="status"><CircleCheck size={18}/>{notice}</p>}
        <Button className="auth-submit" type="submit" disabled={busy}>{busy ? <LoaderCircle className="animate-spin"/> : <>{mode === 'signin' ? 'Sign in to workspace' : mode === 'signup' ? 'Create account' : 'Send reset link'}<ArrowRight/></>}</Button></form>
        {mode === 'forgot' ? <Button variant="link" onClick={() => changeMode('signin')}>Back to sign in</Button> : <div className="auth-security"><ShieldCheck size={16}/><span>Secure access. Private organisation data.</span></div>}
      </div><footer className="auth-footer"><span>© {new Date().getFullYear()} Vermaak</span><span><Mail size={14}/> Enterprise Cloud</span></footer>
    </section>
  </main>
}