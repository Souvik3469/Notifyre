import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useCreateProject } from '@/hooks/use-create-project'
import { ME_QUERY_KEY } from '@/hooks/use-me'
import { getErrorMessage } from '@/lib/error-message'
import { Button, Card, Input } from '@/components/ui'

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
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Card className="w-full max-w-sm p-8">
        <h1 className="mb-1 text-xl font-semibold text-foreground">Create your project</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          A project holds your API keys, templates, and notification history.
        </p>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium text-foreground">Project name</span>
            <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="My Project" />
          </label>
          {createProject.isError && (
            <p className="text-sm text-state-failed">{getErrorMessage(createProject.error)}</p>
          )}
          <Button type="submit" disabled={createProject.isPending} className="mt-2">
            {createProject.isPending ? 'Creating…' : 'Create project'}
          </Button>
        </form>
      </Card>
    </div>
  )
}
