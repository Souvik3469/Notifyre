import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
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
  const createRef = useRef<HTMLDivElement>(null)

  // `reset` is stable across renders (TanStack Query memoizes it); destructuring it keeps this
  // callback — and the effect below that depends on it — from re-creating on every mutation
  // state change.
  const { reset: resetCreateProject } = createProject
  const closeCreate = useCallback((): void => {
    setCreating(false)
    setNewName('')
    resetCreateProject()
  }, [resetCreateProject])

  useEffect(() => {
    if (!creating) return
    function handlePointerDown(event: MouseEvent): void {
      if (createRef.current && !createRef.current.contains(event.target as Node)) {
        closeCreate()
      }
    }
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') closeCreate()
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [creating, closeCreate])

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
          closeCreate()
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

      {/* The create form is an anchored popover, not an inline sibling: rendering the input +
          Create/Cancel buttons (and any error message) inline grew this whole group by ~250px the
          moment "New" was clicked, pushing the nav's right-hand utility group off the edge of the
          header. Absolute positioning keeps the header's own width fixed regardless of state. */}
      <div ref={createRef} className="relative">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={creating}
          aria-haspopup="dialog"
          onClick={() => (creating ? closeCreate() : setCreating(true))}
        >
          <Plus className="h-4 w-4" />
          New
        </Button>

        {creating && (
          <form
            onSubmit={handleCreate}
            className="absolute right-0 top-full z-20 mt-2 w-64 rounded-[var(--radius-panel)] border border-border bg-surface p-3"
          >
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-foreground">New project</span>
              <Input
                autoFocus
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Project name"
              />
            </label>

            {createProject.isError && (
              <p className="mt-2 text-sm text-state-failed">{getErrorMessage(createProject.error)}</p>
            )}

            <div className="mt-3 flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={closeCreate}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={createProject.isPending}>
                {createProject.isPending ? 'Creating…' : 'Create'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
