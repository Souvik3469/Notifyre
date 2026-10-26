import type { McpServer, CallToolResult } from '@modelcontextprotocol/server'
import type { Notifyre, TemplateDetail } from '@notifyre/sdk'
import { z } from 'zod'
import { toolError } from '../errors'

const TOOL = 'get_template'

export const inputSchema = z.strictObject({
  templateId: z.string().min(1).describe('The template id, as returned by list_templates (id).'),
})

export const outputSchema = z.object({
  id: z.string().describe('Template id.'),
  projectId: z.string().describe('Owning project id.'),
  name: z.string().describe('Template name.'),
  type: z.string().describe('Notification type the template is for.'),
  emailSubject: z.string().nullable().describe('Email subject, or null if the template has no email content.'),
  emailHtml: z.string().nullable().describe('Email HTML body, or null.'),
  emailText: z.string().nullable().describe('Email plain-text body, or null.'),
  inappTitle: z.string().nullable().describe('In-app notification title, or null if no in-app content.'),
  inappBody: z.string().nullable().describe('In-app notification body, or null.'),
  inappActionUrl: z.string().nullable().describe('In-app action URL, or null.'),
  createdAt: z.string().describe('ISO 8601 creation time.'),
  updatedAt: z.string().describe('ISO 8601 last-update time.'),
  variables: z
    .array(z.string())
    .describe(
      'Names of the {{variables}} used anywhere in the template, deduplicated, in order of first ' +
        'appearance. Every one must be supplied in send_notification\'s `data`.',
    ),
})

// Same pattern as apps/api's template.renderer.ts, so the names match what the renderer substitutes.
const VARIABLE_PATTERN = /\{\{(\w+)\}\}/g

export function extractVariables(fields: Array<string | null>): string[] {
  const seen = new Set<string>()
  for (const field of fields) {
    if (field === null) continue
    for (const match of field.matchAll(VARIABLE_PATTERN)) seen.add(match[1])
  }
  return [...seen]
}

function summarize(t: TemplateDetail, variables: string[]): string {
  const channels: string[] = []
  if (t.emailSubject !== null || t.emailHtml !== null || t.emailText !== null) channels.push('email')
  if (t.inappTitle !== null || t.inappBody !== null || t.inappActionUrl !== null) channels.push('inapp')
  const head = `Template ${t.id} "${t.name}" (type ${t.type}) has content for: ${channels.join(', ') || 'no channels'}. The full content is in the structured result.`
  if (variables.length === 0) {
    return `${head}\nIt uses no variables, so send_notification needs no \`data\` for it.`
  }
  return (
    `${head}\nVariables: ${variables.join(', ')}.\n` +
    'Every one of these must be supplied in send_notification\'s `data`. A variable that is missing ' +
    'is NOT an error: it is silently rendered as empty text (e.g. "Your order  has shipped") and the ' +
    'recipient receives the broken message.'
  )
}

export function registerGetTemplate(server: McpServer, client: Notifyre): void {
  server.registerTool(
    TOOL,
    {
      title: 'Get template',
      description:
        'Fetch one template by id, including its email/in-app content and `variables`, the ' +
        '{{placeholders}} it expects. list_templates returns no body, so call this before ' +
        'send_notification with a templateId to learn which variables to supply in `data`. A ' +
        'variable you leave out is silently rendered as empty text with no error.',
      inputSchema,
      outputSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ templateId }): Promise<CallToolResult> => {
      try {
        const template = await client.templates.get(templateId)
        const variables = extractVariables([
          template.emailSubject,
          template.emailHtml,
          template.emailText,
          template.inappTitle,
          template.inappBody,
          template.inappActionUrl,
        ])
        return {
          content: [{ type: 'text', text: summarize(template, variables) }],
          structuredContent: { ...template, variables } as unknown as Record<string, unknown>,
        }
      } catch (e) {
        return toolError(e, { tool: TOOL })
      }
    },
  )
}
