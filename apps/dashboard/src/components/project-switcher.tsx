import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { useCreateProject } from '@/hooks/use-create-project'
import { getErrorMessage } from '@/lib/error-message'
import { Button, Input, Select } from '@/components/ui'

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
      <Select value={project.id} onChange={handleSelect} className="w-40" aria-label="Active project">
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>

      {creating ? (
        <form onSubmit={handleCreate} className="flex items-center gap-1">
          <Input
            autoFocus
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New project name"
            className="w-40"
          />
          <Button type="submit" variant="ghost" size="sm" disabled={createProject.isPending}>
            {createProject.isPending ? 'Creating…' : 'Create'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setCreating(false)
              setNewName('')
            }}
          >
            Cancel
          </Button>
        </form>
      ) : (
        <Button type="button" variant="ghost" size="sm" onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" />
          New
        </Button>
      )}

      {createProject.isError && (
        <span className="text-sm text-red-600">{getErrorMessage(createProject.error)}</span>
      )}
    </div>
  )
}
