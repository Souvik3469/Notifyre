import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import type { ListNotificationsResult, NotificationDetail } from '@/lib/api-types'

export interface NotificationsFilter {
  userId?: string
  type?: string
  status?: string
}

export function useNotifications(filter: NotificationsFilter = {}) {
  return useQuery({
    queryKey: ['notifications', filter],
    queryFn: async () => {
      const { data } = await apiClient.get<ListNotificationsResult>('/notifications', {
        params: filter,
      })
      return data
    },
  })
}

export function useNotification(notificationId: string | undefined) {
  return useQuery({
    queryKey: ['notification', notificationId],
    queryFn: async () => {
      const { data } = await apiClient.get<NotificationDetail>(`/notifications/${notificationId}`)
      return data
    },
    enabled: Boolean(notificationId),
  })
}
