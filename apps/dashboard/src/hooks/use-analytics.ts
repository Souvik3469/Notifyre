import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import { useAuth } from '@/hooks/use-auth'
import type { AnalyticsOverview, AnalyticsTimeseries } from '@/lib/api-types'

export function useAnalyticsOverview() {
  const { project } = useAuth()
  return useQuery({
    queryKey: ['analytics', 'overview', project?.id],
    queryFn: async () => {
      const { data } = await apiClient.get<AnalyticsOverview>('/analytics/overview')
      return data
    },
  })
}

export function useAnalyticsTimeseries(granularity: 'hour' | 'day' = 'day') {
  const { project } = useAuth()
  return useQuery({
    queryKey: ['analytics', 'timeseries', granularity, project?.id],
    queryFn: async () => {
      const { data } = await apiClient.get<AnalyticsTimeseries>('/analytics/timeseries', {
        params: { granularity },
      })
      return data
    },
  })
}
