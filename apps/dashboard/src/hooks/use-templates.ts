import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import { useAuth } from '@/hooks/use-auth'
import type {
  CreateTemplateInput,
  TemplateDetail,
  TemplateSummary,
  UpdateTemplateInput,
} from '@/lib/api-types'

export function useTemplates() {
  const { project } = useAuth()
  return useQuery({
    queryKey: ['templates', project?.id],
    queryFn: async () => {
      const { data } = await apiClient.get<TemplateSummary[]>('/templates')
      return data
    },
  })
}

export function useTemplate(templateId: string | undefined) {
  return useQuery({
    queryKey: ['template', templateId],
    queryFn: async () => {
      const { data } = await apiClient.get<TemplateDetail>(`/templates/${templateId}`)
      return data
    },
    enabled: Boolean(templateId),
  })
}

export function useCreateTemplate() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: CreateTemplateInput) => {
      const { data } = await apiClient.post<{ id: string }>('/templates', input)
      return data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['templates'] })
    },
  })
}

export function useUpdateTemplate(templateId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: UpdateTemplateInput) => {
      const { data } = await apiClient.put<TemplateDetail>(`/templates/${templateId}`, input)
      return data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['templates'] })
      void queryClient.invalidateQueries({ queryKey: ['template', templateId] })
    },
  })
}

export function useDeleteTemplate() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (templateId: string) => {
      await apiClient.delete(`/templates/${templateId}`)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['templates'] })
    },
  })
}
