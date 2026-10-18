import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft } from 'lucide-react'
import {
  useCreateTemplate,
  useDeleteTemplate,
  useTemplate,
  useUpdateTemplate,
} from '@/hooks/use-templates'
import { extractVariables, renderHtmlPreview, renderVariables } from '@/lib/template-variables'
import { getErrorMessage } from '@/lib/error-message'
import { useTheme } from '@/hooks/use-theme'
import type { CreateTemplateInput } from '@/lib/api-types'
import { Button, Card, Input, PageHeader, SkeletonRows, Textarea } from '@/components/ui'

const templateFormSchema = z.object({
  name: z.string().min(1, 'Required').max(255),
  type: z.string().min(1, 'Required').max(100),
  emailSubject: z.string().max(500).optional(),
  emailHtml: z.string().optional(),
  emailText: z.string().optional(),
  inappTitle: z.string().max(255).optional(),
  inappBody: z.string().optional(),
  inappActionUrl: z.string().optional(),
})

type TemplateFormValues = z.infer<typeof templateFormSchema>

const EMPTY_VALUES: TemplateFormValues = {
  name: '',
  type: '',
  emailSubject: '',
  emailHtml: '',
  emailText: '',
  inappTitle: '',
  inappBody: '',
  inappActionUrl: '',
}

export const PREVIEW_COLORS = {
  light: { background: '#ffffff', foreground: '#10131a' },
  dark: { background: '#0b0e13', foreground: '#f2f5f8' },
}

function buildPreviewDoc(html: string | undefined, sampleValues: Record<string, string>, resolvedTheme: 'light' | 'dark'): string {
  const { background, foreground } = PREVIEW_COLORS[resolvedTheme]
  const style = `<style>body{margin:0;padding:12px;font-family:system-ui,sans-serif;background:${background};color:${foreground}}</style>`
  return `${style}${renderHtmlPreview(html, sampleValues)}`
}

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium text-foreground">{label}</span>
      {children}
      {error && <span className="text-xs text-state-failed">{error}</span>}
    </label>
  )
}

function emptyToUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

function toPayload(values: TemplateFormValues): CreateTemplateInput {
  const email = {
    subject: emptyToUndefined(values.emailSubject),
    html: emptyToUndefined(values.emailHtml),
    text: emptyToUndefined(values.emailText),
  }
  const inapp = {
    title: emptyToUndefined(values.inappTitle),
    body: emptyToUndefined(values.inappBody),
    actionUrl: emptyToUndefined(values.inappActionUrl),
  }
  const hasEmail = Object.values(email).some(Boolean)
  const hasInapp = Object.values(inapp).some(Boolean)

  return {
    name: values.name,
    type: values.type,
    email: hasEmail ? email : undefined,
    inapp: hasInapp ? inapp : undefined,
  }
}

export function TemplateFormPage() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { resolvedTheme } = useTheme()

  const templateQuery = useTemplate(id)
  const createTemplate = useCreateTemplate()
  const updateTemplate = useUpdateTemplate(id)
  const deleteTemplate = useDeleteTemplate()

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<TemplateFormValues>({
    resolver: zodResolver(templateFormSchema),
    defaultValues: EMPTY_VALUES,
  })

  useEffect(() => {
    if (!templateQuery.data) return
    reset({
      name: templateQuery.data.name,
      type: templateQuery.data.type,
      emailSubject: templateQuery.data.emailSubject ?? '',
      emailHtml: templateQuery.data.emailHtml ?? '',
      emailText: templateQuery.data.emailText ?? '',
      inappTitle: templateQuery.data.inappTitle ?? '',
      inappBody: templateQuery.data.inappBody ?? '',
      inappActionUrl: templateQuery.data.inappActionUrl ?? '',
    })
  }, [templateQuery.data, reset])

  const values = watch()
  const [sampleValues, setSampleValues] = useState<Record<string, string>>({})

  const variables = useMemo(
    () =>
      extractVariables(
        values.emailSubject,
        values.emailHtml,
        values.emailText,
        values.inappTitle,
        values.inappBody,
        values.inappActionUrl,
      ),
    [
      values.emailSubject,
      values.emailHtml,
      values.emailText,
      values.inappTitle,
      values.inappBody,
      values.inappActionUrl,
    ],
  )

  const saveMutation = isEditing ? updateTemplate : createTemplate

  function onSubmit(formValues: TemplateFormValues): void {
    const payload = toPayload(formValues)
    saveMutation.mutate(payload, { onSuccess: () => navigate('/templates') })
  }

  function handleDelete(): void {
    if (!id) return
    if (!window.confirm('Delete this template? This cannot be undone.')) return
    deleteTemplate.mutate(id, { onSuccess: () => navigate('/templates') })
  }

  if (isEditing && templateQuery.isLoading) return <SkeletonRows rows={5} />
  if (isEditing && templateQuery.isError) {
    return <p className="text-sm text-state-failed">{getErrorMessage(templateQuery.error)}</p>
  }

  return (
    <div>
      <Link
        to="/templates"
        className="mb-4 inline-flex items-center gap-1 text-sm text-accent hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to templates
      </Link>
      <PageHeader
        title={isEditing ? 'Edit template' : 'New template'}
        description="Write the message body once; your backend sends only the data that fills it."
      />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Name" error={errors.name?.message}>
              <Input {...register('name')} placeholder="order-shipped" />
            </Field>
            <Field label="Type" error={errors.type?.message}>
              <Input {...register('type')} placeholder="order.shipped" />
            </Field>
          </div>

          <h2 className="mt-2 text-sm font-semibold text-foreground">Email content</h2>
          <Field label="Subject" error={errors.emailSubject?.message}>
            <Input {...register('emailSubject')} placeholder="Your order {{orderNumber}} has shipped!" />
          </Field>
          <Field label="HTML body" error={errors.emailHtml?.message}>
            <Textarea
              {...register('emailHtml')}
              rows={5}
              className="font-mono"
              placeholder="<p>Hi {{firstName}}, your order is on its way.</p>"
            />
          </Field>
          <Field label="Plain-text body" error={errors.emailText?.message}>
            <Textarea {...register('emailText')} rows={3} className="font-mono" />
          </Field>

          <h2 className="mt-2 text-sm font-semibold text-foreground">In-app content</h2>
          <Field label="Title" error={errors.inappTitle?.message}>
            <Input {...register('inappTitle')} placeholder="Order {{orderNumber}} shipped" />
          </Field>
          <Field label="Body" error={errors.inappBody?.message}>
            <Textarea {...register('inappBody')} rows={2} className="font-mono" />
          </Field>
          <Field label="Action URL" error={errors.inappActionUrl?.message}>
            <Input {...register('inappActionUrl')} placeholder="{{trackingUrl}}" />
          </Field>

          {saveMutation.isError && (
            <p className="text-sm text-state-failed">{getErrorMessage(saveMutation.error)}</p>
          )}
          {deleteTemplate.isError && (
            <p className="text-sm text-state-failed">{getErrorMessage(deleteTemplate.error)}</p>
          )}

          <div className="mt-2 flex items-center gap-3">
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving…' : 'Save template'}
            </Button>
            {isEditing && (
              <Button type="button" variant="danger" onClick={handleDelete} disabled={deleteTemplate.isPending}>
                {deleteTemplate.isPending ? 'Deleting…' : 'Delete template'}
              </Button>
            )}
          </div>
        </form>

        <div className="flex flex-col gap-4">
          {variables.length > 0 && (
            <div>
              <h2 className="mb-2 text-sm font-semibold text-foreground">Preview variables</h2>
              <Card className="flex flex-col gap-2 p-4">
                {variables.map((name) => (
                  <label key={name} className="flex items-center gap-2 text-sm">
                    <span className="w-32 shrink-0 text-muted-foreground">{`{{${name}}}`}</span>
                    <Input
                      value={sampleValues[name] ?? ''}
                      onChange={(e) => setSampleValues((prev) => ({ ...prev, [name]: e.target.value }))}
                      className="flex-1"
                      placeholder="sample value"
                    />
                  </label>
                ))}
              </Card>
            </div>
          )}

          <div>
            <h2 className="mb-2 text-sm font-semibold text-foreground">Preview</h2>
            <Card className="flex flex-col gap-4 p-4">
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">Email</p>
                <p className="text-sm font-medium text-foreground">
                  {renderVariables(values.emailSubject, sampleValues) || '—'}
                </p>
                {values.emailHtml ? (
                  <iframe
                    sandbox=""
                    srcDoc={buildPreviewDoc(values.emailHtml, sampleValues, resolvedTheme)}
                    title="Email HTML preview"
                    className="mt-2 h-48 w-full rounded-md border border-border"
                  />
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">No HTML body.</p>
                )}
              </div>
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">In-app</p>
                <p className="text-sm font-medium text-foreground">
                  {renderVariables(values.inappTitle, sampleValues) || '—'}
                </p>
                <p className="text-sm text-muted-foreground">
                  {renderVariables(values.inappBody, sampleValues) || '—'}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {renderVariables(values.inappActionUrl, sampleValues) || '—'}
                </p>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}
