import { useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import type { MeResult, SwitchProjectInput } from '@/lib/api-types'
import { ME_QUERY_KEY } from './use-me'

export function useSwitchProject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: SwitchProjectInput) => {
      const { data } = await apiClient.post<MeResult>('/auth/switch-project', input)
      return data
    },
    onSuccess: (data) => {
      queryClient.setQueryData(ME_QUERY_KEY, data)
    },
  })
}
