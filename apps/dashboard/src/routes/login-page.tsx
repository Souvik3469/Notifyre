import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { getErrorMessage } from '@/lib/error-message'

const inputClass =
  'rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500'

const buttonClass =
  'mt-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium text-gray-700">{label}</span>
      {children}
    </label>
  )
}

function tabClass(active: boolean): string {
  return `flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
    active ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
  }`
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
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="w-full max-w-sm rounded-lg border border-gray-200 bg-white p-8 shadow-sm">
        <h1 className="mb-1 text-xl font-semibold text-gray-900">Notifyre</h1>
        <p className="mb-6 text-sm text-gray-500">Log in or create an account to continue.</p>

        <div className="mb-6 flex gap-2 rounded-md bg-gray-100 p-1">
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
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
                placeholder="you@example.com"
              />
            </Field>
            <Field label="Password">
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
              />
            </Field>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button type="submit" disabled={isPending} className={buttonClass}>
              {isPending ? 'Logging in…' : 'Log in'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSignupSubmit} className="flex flex-col gap-4">
            <Field label="Name">
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
                placeholder="Jane Developer"
              />
            </Field>
            <Field label="Email">
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
                placeholder="you@example.com"
              />
            </Field>
            <Field label="Password">
              <input
                required
                type="password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
              />
            </Field>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button type="submit" disabled={isPending} className={buttonClass}>
              {isPending ? 'Creating account…' : 'Sign up'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
