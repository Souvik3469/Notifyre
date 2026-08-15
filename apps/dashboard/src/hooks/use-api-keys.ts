import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import type { ApiKeyIssued, ApiKeySummary } from '@/lib/api-types'

export function useApiKeys(projectId: string | undefined) {
  return useQuery({
    queryKey: ['api-keys', projectId],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiKeySummary[]>(`/projects/${projectId}/api-keys`)
      return data
    },
    enabled: Boolean(projectId),
  })
}

export function useCreateApiKey(projectId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (name: string) => {
      const { data } = await apiClient.post<ApiKeyIssued>(`/projects/${projectId}/api-keys`, {
        name,
      })
      return data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['api-keys', projectId] })
    },
  })
}

export function useRevokeApiKey(projectId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (keyId: string) => {
      await apiClient.delete(`/projects/${projectId}/api-keys/${keyId}`)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['api-keys', projectId] })
    },
  })
}
