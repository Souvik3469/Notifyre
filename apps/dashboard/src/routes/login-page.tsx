import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { getErrorMessage } from '@/lib/error-message'
import { Button, Card, Input } from '@/components/ui'
import { cn } from '@/lib/cn'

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
    active ? 'bg-surface text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
  )
}

export function LoginPage() {
  const { login, signup } = useAuth()
  const navigate = useNavigate()

  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isPending, setIsPending] = useState(false)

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

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Card className="w-full max-w-sm p-8">
        <h1 className="mb-1 text-xl font-semibold text-foreground">Notifyre</h1>
        <p className="mb-6 text-sm text-muted-foreground">Log in or create an account to continue.</p>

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
            {error && <p className="text-sm text-red-600">{error}</p>}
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
            {error && <p className="text-sm text-red-600">{error}</p>}
            <Button type="submit" disabled={isPending} className="mt-2">
              {isPending ? 'Creating account…' : 'Sign up'}
            </Button>
          </form>
        )}
      </Card>
    </div>
  )
}
