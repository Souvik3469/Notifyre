import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import type { CurrentProjectResult } from '@/lib/api-types'

// Only needed as a fallback: the "create a new project" connect flow already gets
// projectId/projectName back from POST /v1/projects. The "paste an existing key" flow
// doesn't, so anything that needs a projectId (Settings) resolves it here instead.
export function useCurrentProject(enabled: boolean) {
  return useQuery({
    queryKey: ['current-project'],
    queryFn: async () => {
      const { data } = await apiClient.get<CurrentProjectResult>('/projects/me')
      return data
    },
    enabled,
  })
}
