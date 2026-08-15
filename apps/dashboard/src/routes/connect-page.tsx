import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { useCreateProject } from '@/hooks/use-create-project'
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

export function ConnectPage() {
  const { connect } = useAuth()
  const navigate = useNavigate()
  const createProject = useCreateProject()

  const [mode, setMode] = useState<'existing' | 'new'>('new')
  const [apiKey, setApiKey] = useState('')
  const [projectName, setProjectName] = useState('')
  const [ownerEmail, setOwnerEmail] = useState('')

  function handleExistingSubmit(event: FormEvent): void {
    event.preventDefault()
    connect({ apiKey: apiKey.trim() })
    void navigate('/notifications')
  }

  function handleNewSubmit(event: FormEvent): void {
    event.preventDefault()
    createProject.mutate(
      { name: projectName, ownerEmail },
      {
        onSuccess: (result) => {
          connect({
            apiKey: result.apiKey.key,
            projectId: result.project.id,
            projectName: result.project.name,
          })
          void navigate('/notifications')
        },
      },
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="w-full max-w-sm rounded-lg border border-gray-200 bg-white p-8 shadow-sm">
        <h1 className="mb-1 text-xl font-semibold text-gray-900">Notifyre</h1>
        <p className="mb-6 text-sm text-gray-500">Connect with an API key to continue.</p>

        <div className="mb-6 flex gap-2 rounded-md bg-gray-100 p-1">
          <button type="button" onClick={() => setMode('new')} className={tabClass(mode === 'new')}>
            Create project
          </button>
          <button
            type="button"
            onClick={() => setMode('existing')}
            className={tabClass(mode === 'existing')}
          >
            Use existing key
          </button>
        </div>

        {mode === 'new' ? (
          <form onSubmit={handleNewSubmit} className="flex flex-col gap-4">
            <Field label="Project name">
              <input
                required
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                className={inputClass}
                placeholder="My Project"
              />
            </Field>
            <Field label="Owner email">
              <input
                required
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                className={inputClass}
                placeholder="you@example.com"
              />
            </Field>
            {createProject.isError && (
              <p className="text-sm text-red-600">{getErrorMessage(createProject.error)}</p>
            )}
            <button type="submit" disabled={createProject.isPending} className={buttonClass}>
              {createProject.isPending ? 'Creating…' : 'Create project'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleExistingSubmit} className="flex flex-col gap-4">
            <Field label="API key">
              <input
                required
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className={inputClass}
                placeholder="nfy_test_..."
              />
            </Field>
            <button type="submit" className={buttonClass}>
              Connect
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
