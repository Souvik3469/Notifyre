import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import type { AnalyticsOverview, AnalyticsTimeseries } from '@/lib/api-types'

export function useAnalyticsOverview() {
  return useQuery({
    queryKey: ['analytics', 'overview'],
    queryFn: async () => {
      const { data } = await apiClient.get<AnalyticsOverview>('/analytics/overview')
      return data
    },
  })
}

export function useAnalyticsTimeseries(granularity: 'hour' | 'day' = 'day') {
  return useQuery({
    queryKey: ['analytics', 'timeseries', granularity],
    queryFn: async () => {
      const { data } = await apiClient.get<AnalyticsTimeseries>('/analytics/timeseries', {
        params: { granularity },
      })
      return data
    },
  })
}
