import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import type { MeResult } from '@/lib/api-types'

export const ME_QUERY_KEY = ['me']

export function useMe() {
  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: async () => {
      const { data } = await apiClient.get<MeResult>('/auth/me')
      return data
    },
    retry: false,
  })
}
