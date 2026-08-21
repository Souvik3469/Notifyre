import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { useCurrentProject } from '@/hooks/use-current-project'
import { useUpdateProject } from '@/hooks/use-update-project'
import { useApiKeys, useCreateApiKey, useRevokeApiKey } from '@/hooks/use-api-keys'
import { getErrorMessage } from '@/lib/error-message'

const inputClass =
  'rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500'

const buttonClass =
  'rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50'

export function SettingsPage() {
  const { auth, connect } = useAuth()
  const needsProjectId = !auth?.projectId
  const currentProjectQuery = useCurrentProject(needsProjectId)

  useEffect(() => {
    if (needsProjectId && currentProjectQuery.data && auth) {
      connect({
        ...auth,
        projectId: currentProjectQuery.data.id,
        projectName: currentProjectQuery.data.name,
      })
    }
  }, [needsProjectId, currentProjectQuery.data, auth, connect])

  const projectId = auth?.projectId ?? currentProjectQuery.data?.id
  const projectName = auth?.projectName ?? currentProjectQuery.data?.name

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
    if (!trimmed || !auth) return
    updateProject.mutate(trimmed, {
      onSuccess: (result) => {
        connect({ ...auth, projectId: result.id, projectName: result.name })
      },
    })
  }

  function handleRevoke(keyId: string): void {
    if (!window.confirm('Revoke this API key? Anything using it will immediately stop working.')) {
      return
    }
    revokeApiKey.mutate(keyId)
  }

  if (needsProjectId && currentProjectQuery.isLoading) {
    return <p className="text-sm text-gray-500">Loading…</p>
  }
  if (needsProjectId && currentProjectQuery.isError) {
    return <p className="text-sm text-red-600">{getErrorMessage(currentProjectQuery.error)}</p>
  }

  return (
    <div>
      <h1 className="mb-6 text-lg font-semibold text-gray-900">Settings</h1>

      <h2 className="mb-2 text-sm font-semibold text-gray-700">Project name</h2>
      <form onSubmit={handleRename} className="mb-2 flex gap-2">
        <input
          required
          value={projectNameInput}
          onChange={(e) => setProjectNameInput(e.target.value)}
          className={`${inputClass} w-64`}
        />
        <button
          type="submit"
          disabled={updateProject.isPending || projectNameInput.trim() === projectName}
          className={buttonClass}
        >
          {updateProject.isPending ? 'Saving…' : 'Save'}
        </button>
        {updateProject.isSuccess && <span className="self-center text-sm text-green-600">Saved.</span>}
      </form>
      {updateProject.isError && (
        <p className="mb-4 text-sm text-red-600">{getErrorMessage(updateProject.error)}</p>
      )}

      <h2 className="mb-2 mt-8 text-sm font-semibold text-gray-700">API keys</h2>
      <p className="mb-6 text-sm text-gray-500">
        A new key is shown in full exactly once, at creation — it can't be retrieved again.
      </p>

      {issuedKey && (
        <div className="mb-6 rounded-lg border border-indigo-200 bg-indigo-50 p-4">
          <p className="mb-2 text-sm font-medium text-indigo-900">
            Copy this key now — it won't be shown again.
          </p>
          <code className="block break-all rounded-md bg-white px-3 py-2 text-sm text-gray-900">
            {issuedKey}
          </code>
          <button
            type="button"
            onClick={() => setIssuedKey(null)}
            className="mt-2 text-sm text-indigo-600 hover:underline"
          >
            Done
          </button>
        </div>
      )}

      <form onSubmit={handleCreate} className="mb-2 flex gap-2">
        <input
          required
          value={newKeyName}
          onChange={(e) => setNewKeyName(e.target.value)}
          placeholder="Key name, e.g. Production Server"
          className={`${inputClass} w-64`}
        />
        <button type="submit" disabled={createApiKey.isPending} className={buttonClass}>
          {createApiKey.isPending ? 'Creating…' : 'Create key'}
        </button>
      </form>
      {createApiKey.isError && (
        <p className="mb-4 text-sm text-red-600">{getErrorMessage(createApiKey.error)}</p>
      )}

      <div className="mt-4">
        {apiKeysQuery.isLoading && <p className="text-sm text-gray-500">Loading…</p>}
        {apiKeysQuery.isError && (
          <p className="text-sm text-red-600">{getErrorMessage(apiKeysQuery.error)}</p>
        )}

        {apiKeysQuery.data && (
          <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
            <table className="w-full text-sm">
              <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Prefix</th>
                  <th className="px-4 py-2 font-medium">Last used</th>
                  <th className="px-4 py-2 font-medium">Created</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {apiKeysQuery.data.map((key) => (
                  <tr key={key.id} className={key.revokedAt ? 'opacity-50' : ''}>
                    <td className="px-4 py-2 text-gray-900">{key.name}</td>
                    <td className="px-4 py-2 font-mono text-xs text-gray-500">{key.keyPrefix}…</td>
                    <td className="px-4 py-2 text-gray-500">
                      {key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleString() : 'Never'}
                    </td>
                    <td className="px-4 py-2 text-gray-500">
                      {new Date(key.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2">
                      {key.revokedAt ? (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">
                          Revoked
                        </span>
                      ) : (
                        <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      {!key.revokedAt && (
                        <button
                          type="button"
                          onClick={() => handleRevoke(key.id)}
                          disabled={revokeApiKey.isPending}
                          className="text-sm text-red-600 hover:underline disabled:opacity-50"
                        >
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
