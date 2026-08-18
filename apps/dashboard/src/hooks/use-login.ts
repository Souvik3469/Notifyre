import { useMutation } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import type { LoginInput, AuthUser } from '@/lib/api-types'

export function useLogin() {
  return useMutation({
    mutationFn: async (input: LoginInput) => {
      const { data } = await apiClient.post<AuthUser>('/auth/login', input)
      return data
    },
  })
}
