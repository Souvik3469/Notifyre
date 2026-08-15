import { useMutation } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import type { CreateProjectInput, CreateProjectResult } from '@/lib/api-types'

/** The one public, unauthenticated call — see api-contract.md's "Projects & API Keys" section. */
export function useCreateProject() {
  return useMutation({
    mutationFn: async (input: CreateProjectInput) => {
      const { data } = await apiClient.post<CreateProjectResult>('/projects', input)
      return data
    },
  })
}
