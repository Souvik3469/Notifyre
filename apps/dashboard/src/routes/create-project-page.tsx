import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useCreateProject } from '@/hooks/use-create-project'
import { ME_QUERY_KEY } from '@/hooks/use-me'
import { getErrorMessage } from '@/lib/error-message'

const inputClass =
  'rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500'

const buttonClass =
  'mt-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50'

export function CreateProjectPage() {
  const queryClient = useQueryClient()
  const createProject = useCreateProject()
  const [name, setName] = useState('')

  function handleSubmit(event: FormEvent): void {
    event.preventDefault()
    createProject.mutate(
      { name },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
        },
      },
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="w-full max-w-sm rounded-lg border border-gray-200 bg-white p-8 shadow-sm">
        <h1 className="mb-1 text-xl font-semibold text-gray-900">Create your project</h1>
        <p className="mb-6 text-sm text-gray-500">
          A project holds your API keys, templates, and notification history.
        </p>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium text-gray-700">Project name</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
              placeholder="My Project"
            />
          </label>
          {createProject.isError && (
            <p className="text-sm text-red-600">{getErrorMessage(createProject.error)}</p>
          )}
          <button type="submit" disabled={createProject.isPending} className={buttonClass}>
            {createProject.isPending ? 'Creating…' : 'Create project'}
          </button>
        </form>
      </div>
    </div>
  )
}
