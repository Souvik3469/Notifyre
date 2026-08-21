import { useState, type FormEvent } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { useCreateProject } from '@/hooks/use-create-project'
import { getErrorMessage } from '@/lib/error-message'

const inputClass =
  'rounded-md border border-gray-300 px-2 py-1 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500'

export function ProjectSwitcher() {
  const { project, projects, switchProject } = useAuth()
  const createProject = useCreateProject()
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')

  function handleSelect(event: React.ChangeEvent<HTMLSelectElement>): void {
    const projectId = event.target.value
    if (projectId && projectId !== project?.id) {
      void switchProject(projectId)
    }
  }

  function handleCreate(event: FormEvent): void {
    event.preventDefault()
    createProject.mutate(
      { name: newName },
      {
        onSuccess: (result) => {
          setNewName('')
          setCreating(false)
          void switchProject(result.project.id)
        },
      },
    )
  }

  if (!project) return null

  return (
    <div className="flex items-center gap-2">
      <select
        value={project.id}
        onChange={handleSelect}
        className={inputClass}
        aria-label="Active project"
      >
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>

      {creating ? (
        <form onSubmit={handleCreate} className="flex items-center gap-1">
          <input
            autoFocus
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New project name"
            className={`${inputClass} w-40`}
          />
          <button
            type="submit"
            disabled={createProject.isPending}
            className="text-sm text-indigo-600 hover:underline disabled:opacity-50"
          >
            {createProject.isPending ? 'Creating…' : 'Create'}
          </button>
          <button
            type="button"
            onClick={() => {
              setCreating(false)
              setNewName('')
            }}
            className="text-sm text-gray-500 hover:text-gray-700"
          >
            Cancel
          </button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="text-sm text-gray-500 hover:text-gray-900"
        >
          + New
        </button>
      )}

      {createProject.isError && (
        <span className="text-sm text-red-600">{getErrorMessage(createProject.error)}</span>
      )}
    </div>
  )
}
