import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  useCreateTemplate,
  useDeleteTemplate,
  useTemplate,
  useUpdateTemplate,
} from '@/hooks/use-templates'
import { extractVariables, renderHtmlPreview, renderVariables } from '@/lib/template-variables'
import { getErrorMessage } from '@/lib/error-message'
import type { CreateTemplateInput } from '@/lib/api-types'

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

const inputClass =
  'rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500'

const textareaClass = `${inputClass} font-mono`

const buttonClass =
  'rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50'

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium text-gray-700">{label}</span>
      {children}
      {error && <span className="text-xs text-red-600">{error}</span>}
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

  if (isEditing && templateQuery.isLoading) return <p className="text-sm text-gray-500">Loading…</p>
  if (isEditing && templateQuery.isError) {
    return <p className="text-sm text-red-600">{getErrorMessage(templateQuery.error)}</p>
  }

  return (
    <div>
      <Link to="/templates" className="mb-4 inline-block text-sm text-indigo-600 hover:underline">
        ← Back to templates
      </Link>
      <h1 className="mb-6 text-lg font-semibold text-gray-900">
        {isEditing ? 'Edit template' : 'New template'}
      </h1>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Name" error={errors.name?.message}>
              <input {...register('name')} className={inputClass} placeholder="order-shipped" />
            </Field>
            <Field label="Type" error={errors.type?.message}>
              <input {...register('type')} className={inputClass} placeholder="order.shipped" />
            </Field>
          </div>

          <h2 className="mt-2 text-sm font-semibold text-gray-700">Email content</h2>
          <Field label="Subject" error={errors.emailSubject?.message}>
            <input
              {...register('emailSubject')}
              className={inputClass}
              placeholder="Your order {{orderNumber}} has shipped!"
            />
          </Field>
          <Field label="HTML body" error={errors.emailHtml?.message}>
            <textarea
              {...register('emailHtml')}
              rows={5}
              className={textareaClass}
              placeholder="<p>Hi {{firstName}}, your order is on its way.</p>"
            />
          </Field>
          <Field label="Plain-text body" error={errors.emailText?.message}>
            <textarea {...register('emailText')} rows={3} className={textareaClass} />
          </Field>

          <h2 className="mt-2 text-sm font-semibold text-gray-700">In-app content</h2>
          <Field label="Title" error={errors.inappTitle?.message}>
            <input
              {...register('inappTitle')}
              className={inputClass}
              placeholder="Order {{orderNumber}} shipped"
            />
          </Field>
          <Field label="Body" error={errors.inappBody?.message}>
            <textarea {...register('inappBody')} rows={2} className={textareaClass} />
          </Field>
          <Field label="Action URL" error={errors.inappActionUrl?.message}>
            <input {...register('inappActionUrl')} className={inputClass} placeholder="{{trackingUrl}}" />
          </Field>

          {saveMutation.isError && (
            <p className="text-sm text-red-600">{getErrorMessage(saveMutation.error)}</p>
          )}
          {deleteTemplate.isError && (
            <p className="text-sm text-red-600">{getErrorMessage(deleteTemplate.error)}</p>
          )}

          <div className="mt-2 flex items-center gap-3">
            <button type="submit" disabled={saveMutation.isPending} className={buttonClass}>
              {saveMutation.isPending ? 'Saving…' : 'Save template'}
            </button>
            {isEditing && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleteTemplate.isPending}
                className="text-sm text-red-600 hover:underline disabled:opacity-50"
              >
                {deleteTemplate.isPending ? 'Deleting…' : 'Delete template'}
              </button>
            )}
          </div>
        </form>

        <div className="flex flex-col gap-4">
          {variables.length > 0 && (
            <div>
              <h2 className="mb-2 text-sm font-semibold text-gray-700">Preview variables</h2>
              <div className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-white p-4">
                {variables.map((name) => (
                  <label key={name} className="flex items-center gap-2 text-sm">
                    <span className="w-32 shrink-0 text-gray-500">{`{{${name}}}`}</span>
                    <input
                      value={sampleValues[name] ?? ''}
                      onChange={(e) =>
                        setSampleValues((prev) => ({ ...prev, [name]: e.target.value }))
                      }
                      className={`${inputClass} flex-1`}
                      placeholder="sample value"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          <div>
            <h2 className="mb-2 text-sm font-semibold text-gray-700">Preview</h2>
            <div className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-4">
              <div>
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-400">Email</p>
                <p className="text-sm font-medium text-gray-900">
                  {renderVariables(values.emailSubject, sampleValues) || '—'}
                </p>
                {values.emailHtml ? (
                  <iframe
                    sandbox=""
                    srcDoc={renderHtmlPreview(values.emailHtml, sampleValues)}
                    title="Email HTML preview"
                    className="mt-2 h-48 w-full rounded-md border border-gray-200"
                  />
                ) : (
                  <p className="mt-2 text-sm text-gray-400">No HTML body.</p>
                )}
              </div>
              <div>
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-400">In-app</p>
                <p className="text-sm font-medium text-gray-900">
                  {renderVariables(values.inappTitle, sampleValues) || '—'}
                </p>
                <p className="text-sm text-gray-600">
                  {renderVariables(values.inappBody, sampleValues) || '—'}
                </p>
                <p className="mt-1 text-xs text-gray-400">
                  {renderVariables(values.inappActionUrl, sampleValues) || '—'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
