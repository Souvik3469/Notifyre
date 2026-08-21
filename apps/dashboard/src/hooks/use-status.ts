import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import type { SystemStatus } from '@/lib/api-types'

const REFETCH_INTERVAL_MS = 10_000

// GET /v1/status is public (no API key required) — this hook works whether or not
// the visitor has ever connected a project.
export function useStatus() {
  return useQuery({
    queryKey: ['status'],
    queryFn: async () => {
      const { data } = await apiClient.get<SystemStatus>('/status')
      return data
    },
    refetchInterval: REFETCH_INTERVAL_MS,
  })
}
