import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import { useAuth } from '@/hooks/use-auth'
import type { ListNotificationsResult, NotificationDetail } from '@/lib/api-types'

export interface NotificationsFilter {
  userId?: string
  type?: string
  status?: string
}

export function useNotifications(filter: NotificationsFilter = {}) {
  const { project } = useAuth()
  return useQuery({
    queryKey: ['notifications', project?.id, filter],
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
