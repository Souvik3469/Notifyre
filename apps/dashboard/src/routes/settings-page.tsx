import { useEffect, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/hooks/use-auth'
import { ME_QUERY_KEY } from '@/hooks/use-me'
import { useUpdateProject } from '@/hooks/use-update-project'
import { useApiKeys, useCreateApiKey, useRevokeApiKey } from '@/hooks/use-api-keys'
import { getErrorMessage } from '@/lib/error-message'
import { Badge, Button, Input, Table, TableBody, TableHead, TableRow, Td, Th } from '@/components/ui'

export function SettingsPage() {
  const { project } = useAuth()
  const queryClient = useQueryClient()
  const projectId = project?.id
  const projectName = project?.name

  const apiKeysQuery = useApiKeys(projectId)
  const createApiKey = useCreateApiKey(projectId)
  const revokeApiKey = useRevokeApiKey(projectId)
  const updateProject = useUpdateProject(projectId)

  const [newKeyName, setNewKeyName] = useState('')
  const [issuedKey, setIssuedKey] = useState<string | null>(null)
  const [projectNameInput, setProjectNameInput] = useState('')

  useEffect(() => {
    if (projectName) setProjectNameInput(projectName)
  }, [projectName])

  function handleCreate(event: FormEvent): void {
    event.preventDefault()
    createApiKey.mutate(newKeyName, {
      onSuccess: (result) => {
        setIssuedKey(result.key)
        setNewKeyName('')
      },
    })
  }

  function handleRename(event: FormEvent): void {
    event.preventDefault()
    const trimmed = projectNameInput.trim()
    if (!trimmed) return
    updateProject.mutate(trimmed, {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
      },
    })
  }

  function handleRevoke(keyId: string): void {
    if (!window.confirm('Revoke this API key? Anything using it will immediately stop working.')) {
      return
    }
    revokeApiKey.mutate(keyId)
  }

  return (
    <div>
      <h1 className="mb-6 text-lg font-semibold text-foreground">Settings</h1>

      <h2 className="mb-2 text-sm font-semibold text-foreground">Project name</h2>
      <form onSubmit={handleRename} className="mb-2 flex gap-2">
        <Input
          required
          value={projectNameInput}
          onChange={(e) => setProjectNameInput(e.target.value)}
          className="w-64"
        />
        <Button type="submit" disabled={updateProject.isPending || projectNameInput.trim() === projectName}>
          {updateProject.isPending ? 'Saving…' : 'Save'}
        </Button>
        {updateProject.isSuccess && <span className="self-center text-sm text-green-600 dark:text-green-400">Saved.</span>}
      </form>
      {updateProject.isError && (
        <p className="mb-4 text-sm text-red-600">{getErrorMessage(updateProject.error)}</p>
      )}

      <h2 className="mb-2 mt-8 text-sm font-semibold text-foreground">API keys</h2>
      <p className="mb-6 text-sm text-muted-foreground">
        A new key is shown in full exactly once, at creation — it can't be retrieved again.
      </p>

      {issuedKey && (
        <div className="mb-6 rounded-lg border border-accent/30 bg-accent/10 p-4">
          <p className="mb-2 text-sm font-medium text-foreground">
            Copy this key now — it won't be shown again.
          </p>
          <code className="block break-all rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground">
            {issuedKey}
          </code>
          <Button type="button" variant="ghost" size="sm" className="mt-2 px-0" onClick={() => setIssuedKey(null)}>
            Done
          </Button>
        </div>
      )}

      <form onSubmit={handleCreate} className="mb-2 flex gap-2">
        <Input
          required
          value={newKeyName}
          onChange={(e) => setNewKeyName(e.target.value)}
          placeholder="Key name, e.g. Production Server"
          className="w-64"
        />
        <Button type="submit" disabled={createApiKey.isPending}>
          {createApiKey.isPending ? 'Creating…' : 'Create key'}
        </Button>
      </form>
      {createApiKey.isError && (
        <p className="mb-4 text-sm text-red-600">{getErrorMessage(createApiKey.error)}</p>
      )}

      <div className="mt-4">
        {apiKeysQuery.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {apiKeysQuery.isError && (
          <p className="text-sm text-red-600">{getErrorMessage(apiKeysQuery.error)}</p>
        )}

        {apiKeysQuery.data && (
          <Table>
            <TableHead>
              <tr>
                <Th>Name</Th>
                <Th>Prefix</Th>
                <Th>Last used</Th>
                <Th>Created</Th>
                <Th>Status</Th>
                <Th />
              </tr>
            </TableHead>
            <TableBody>
              {apiKeysQuery.data.map((key) => (
                <TableRow key={key.id} className={key.revokedAt ? 'opacity-50' : ''}>
                  <Td>{key.name}</Td>
                  <Td className="font-mono text-xs text-muted-foreground">{key.keyPrefix}…</Td>
                  <Td className="text-muted-foreground">
                    {key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleString() : 'Never'}
                  </Td>
                  <Td className="text-muted-foreground">{new Date(key.createdAt).toLocaleString()}</Td>
                  <Td>
                    {key.revokedAt ? <Badge variant="neutral">Revoked</Badge> : <Badge variant="success">Active</Badge>}
                  </Td>
                  <Td className="text-right">
                    {!key.revokedAt && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(key.id)}
                        disabled={revokeApiKey.isPending}
                        className="text-sm text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
                      >
                        Revoke
                      </button>
                    )}
                  </Td>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  )
}
