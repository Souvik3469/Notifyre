import { useMutation } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import type { SignupInput, AuthUser } from '@/lib/api-types'

export function useSignup() {
  return useMutation({
    mutationFn: async (input: SignupInput) => {
      const { data } = await apiClient.post<AuthUser>('/auth/signup', input)
      return data
    },
  })
}
