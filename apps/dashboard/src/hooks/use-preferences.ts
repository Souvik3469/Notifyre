import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import { useAuth } from '@/hooks/use-auth'
import type { GetPreferencesResult, PreferenceEntry, SetPreferencesResult } from '@/lib/api-types'

export function usePreferences(userId: string | undefined) {
  const { project } = useAuth()
  return useQuery({
    queryKey: ['preferences', project?.id, userId],
    queryFn: async () => {
      const { data } = await apiClient.get<GetPreferencesResult>(`/preferences/${userId}`)
      return data
    },
    enabled: Boolean(userId),
  })
}

export function useSetPreferences(userId: string | undefined) {
  const queryClient = useQueryClient()
  const { project } = useAuth()
  return useMutation({
    mutationFn: async (preferences: PreferenceEntry[]) => {
      const { data } = await apiClient.put<SetPreferencesResult>(`/preferences/${userId}`, {
        preferences,
      })
      return data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['preferences', project?.id, userId] })
    },
  })
}
