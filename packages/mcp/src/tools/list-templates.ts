import type { McpServer, CallToolResult } from '@modelcontextprotocol/server'
import type { Notifyre, TemplateSummary } from '@notifyre/sdk'
import { z } from 'zod'
import { toolError } from '../errors'

const TOOL = 'list_templates'

export const inputSchema = z.strictObject({})

export const outputSchema = z.object({
  templates: z
    .array(
      z.object({
        id: z.string().describe('Template id; pass to get_template, or to send_notification as templateId.'),
        name: z.string().describe('Human-readable template name.'),
        type: z.string().describe('Notification type the template is for, e.g. order.shipped.'),
        createdAt: z.string().describe('ISO 8601 creation time.'),
        updatedAt: z.string().describe('ISO 8601 last-update time.'),
      }),
    )
    .describe('All templates in this project. Empty if none exist.'),
})

function summarize(templates: TemplateSummary[]): string {
  if (templates.length === 0) {
    return 'No templates exist in this project yet. This is not an error; a notification can still be sent without a template.'
  }
  const lines = templates.map((t) => `- ${t.id} | ${t.name} | type ${t.type} | updated ${t.updatedAt}`)
  return `${templates.length} template(s) (id | name | type | updated):\n${lines.join('\n')}\nThis list has no template content or variables; call get_template with an id to see them.`
}

export function registerListTemplates(server: McpServer, client: Notifyre): void {
  server.registerTool(
    TOOL,
    {
      title: 'List templates',
      description:
        'List every notification template in this project (id, name, type, timestamps). Returns ' +
        'summaries only, with no body or variables; call get_template with an id to see what a ' +
        'template contains and which variables it needs. An empty result is not an error, it means ' +
        'no templates exist.',
      inputSchema,
      outputSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (): Promise<CallToolResult> => {
      try {
        const templates = await client.templates.list()
        return {
          content: [{ type: 'text', text: summarize(templates) }],
          structuredContent: { templates } as unknown as Record<string, unknown>,
        }
      } catch (e) {
        return toolError(e, { tool: TOOL })
      }
    },
  )
}
