import { useMutation } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'

export function useLogout() {
  return useMutation({
    mutationFn: async () => {
      await apiClient.post('/auth/logout')
    },
  })
}
