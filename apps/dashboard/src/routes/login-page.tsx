import { useState, type FormEvent, type ReactNode } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { getErrorMessage } from '@/lib/error-message'
import { Button, Card, Input } from '@/components/ui'
import { cn } from '@/lib/cn'
import { BASE_URL } from '@/lib/api-client'

const GOOGLE_LOGIN_URL = `${BASE_URL}/auth/google`

// Google-reported OAuth failure codes -> a message a person actually understands. Anything not
// in this map (including AuthService's own AppException codes, lowercased, e.g.
// "unprocessable") falls through to the generic message rather than showing a raw code.
const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google_not_configured: 'Google sign-in is not available right now.',
  google_cancelled: 'Google sign-in was cancelled.',
}
const GOOGLE_ERROR_FALLBACK = 'Google sign-in failed. Please try again.'

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-4 w-4" aria-hidden>
      <path
        fill="#EA4335"
        d="M24 9.5c3.4 0 6.4 1.2 8.8 3.5l6.5-6.5C35.4 2.6 30.1 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.6 5.9C12.1 13 17.6 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.6c-.5 3-2.2 5.5-4.6 7.2l7.3 5.7c4.3-4 6.8-9.8 6.8-17.4z"
      />
      <path
        fill="#FBBC05"
        d="M10.2 28.1c-.5-1.5-.8-3.1-.8-4.6s.3-3.1.8-4.6l-7.6-5.9C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.9z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.1 0 11.4-2 15.2-5.5l-7.3-5.7c-2 1.4-4.7 2.2-7.9 2.2-6.4 0-11.9-3.5-13.8-9.6l-7.6 5.9C6.5 42.6 14.6 48 24 48z"
      />
    </svg>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium text-foreground">{label}</span>
      {children}
    </label>
  )
}

function tabClass(active: boolean): string {
  return cn(
    'flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
    active ? 'bg-surface text-foreground' : 'text-muted-foreground hover:text-foreground',
  )
}

export function LoginPage() {
  const { user, isLoading, login, signup } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isPending, setIsPending] = useState(false)

  const googleErrorCode = searchParams.get('error')
  const googleError = googleErrorCode
    ? (GOOGLE_ERROR_MESSAGES[googleErrorCode] ?? GOOGLE_ERROR_FALLBACK)
    : null

  async function handleLoginSubmit(event: FormEvent): Promise<void> {
    event.preventDefault()
    setError(null)
    setIsPending(true)
    try {
      await login({ email, password })
      void navigate('/notifications')
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setIsPending(false)
    }
  }

  async function handleSignupSubmit(event: FormEvent): Promise<void> {
    event.preventDefault()
    setError(null)
    setIsPending(true)
    try {
      await signup({ email, password, name })
      void navigate('/notifications')
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setIsPending(false)
    }
  }

  // A session can already exist here (back button after logging in, a stale bookmark, a second
  // tab) — showing the login form again would look like the earlier login didn't take effect.
  if (!isLoading && user) return <Navigate to="/notifications" replace />

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Card className="w-full max-w-sm p-8">
        <h1 className="mb-1 text-xl font-semibold text-foreground">Notifyre</h1>
        <p className="mb-6 text-sm text-muted-foreground">Log in or create an account to continue.</p>

        {googleError && <p className="mb-4 text-sm text-state-failed">{googleError}</p>}

        <a
          href={GOOGLE_LOGIN_URL}
          className="mb-6 flex items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
        >
          <GoogleIcon />
          Continue with Google
        </a>

        <div className="mb-6 flex items-center gap-3">
          <span className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">or</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <div className="mb-6 flex gap-2 rounded-md bg-muted p-1">
          <button type="button" onClick={() => setMode('login')} className={tabClass(mode === 'login')}>
            Log in
          </button>
          <button
            type="button"
            onClick={() => setMode('signup')}
            className={tabClass(mode === 'signup')}
          >
            Sign up
          </button>
        </div>

        {mode === 'login' ? (
          <form onSubmit={handleLoginSubmit} className="flex flex-col gap-4">
            <Field label="Email">
              <Input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </Field>
            <Field label="Password">
              <Input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            {error && <p className="text-sm text-state-failed">{error}</p>}
            <Button type="submit" disabled={isPending} className="mt-2">
              {isPending ? 'Logging in…' : 'Log in'}
            </Button>
          </form>
        ) : (
          <form onSubmit={handleSignupSubmit} className="flex flex-col gap-4">
            <Field label="Name">
              <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Developer" />
            </Field>
            <Field label="Email">
              <Input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </Field>
            <Field label="Password">
              <Input
                required
                type="password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            {error && <p className="text-sm text-state-failed">{error}</p>}
            <Button type="submit" disabled={isPending} className="mt-2">
              {isPending ? 'Creating account…' : 'Sign up'}
            </Button>
          </form>
        )}
      </Card>
    </div>
  )
}
