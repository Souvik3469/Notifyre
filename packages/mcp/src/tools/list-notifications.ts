import type { McpServer, CallToolResult } from '@modelcontextprotocol/server'
import type { Notifyre, ListNotificationsResult } from '@notifyre/sdk'
import { z } from 'zod'
import { toolError } from '../errors'

const TOOL = 'list_notifications'

export const inputSchema = z.strictObject({
  userId: z.string().min(1).optional().describe('Only return notifications sent to this user id.'),
  type: z.string().min(1).optional().describe('Only return notifications of this type, e.g. order.shipped.'),
  status: z
    .enum(['queued', 'sending', 'delivered', 'partially_delivered', 'failed'])
    .optional()
    .describe(
      'Only return notifications with this status: queued, sending, delivered, partially_delivered ' +
        '(some channels delivered, some failed) or failed.',
    ),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe('Maximum number of notifications to return per page. Between 1 and 100 (maximum 100).'),
  cursor: z
    .string()
    .min(1)
    .optional()
    .describe('Pagination cursor taken from a previous result. Omit for the first page.'),
})

export const outputSchema = z.object({
  data: z
    .array(
      z.object({
        id: z.string().describe('Notification id; pass to get_notification for details.'),
        userId: z.string().describe('Recipient user id.'),
        type: z.string().describe('Notification type.'),
        status: z.string().describe('queued, sending, delivered, partially_delivered or failed.'),
        channels: z.array(z.string()).describe('Channels routed to.'),
        createdAt: z.string().describe('ISO 8601 creation time.'),
        scheduledAt: z.string().nullable().describe('ISO 8601 scheduled time, or null if immediate.'),
      }),
    )
    .describe('Notifications on this page, newest first.'),
  pagination: z
    .object({
      cursor: z.string().nullable().describe('Cursor for the next page, or null if there is none.'),
      hasMore: z.boolean().describe('True if more notifications exist beyond this page.'),
    })
    .describe('Paging state.'),
})

function summarize(result: ListNotificationsResult): string {
  const { data, pagination } = result
  if (data.length === 0) return 'No notifications matched these filters.'
  const lines = data.map(
    (n) => `- ${n.id} | user ${n.userId} | ${n.type} | ${n.status} | ${n.channels.join(',')} | ${n.createdAt}`,
  )
  const paging =
    pagination.hasMore && pagination.cursor
      ? `More results exist. For the next page, call list_notifications again with the same filters and cursor "${pagination.cursor}".`
      : 'This is the last page.'
  return `${data.length} notification(s) (id | user | type | status | channels | created):\n${lines.join('\n')}\n${paging}`
}

export function registerListNotifications(server: McpServer, client: Notifyre): void {
  server.registerTool(
    TOOL,
    {
      title: 'List notifications',
      description:
        'List recent notifications in this project, newest first, optionally filtered by userId, type ' +
        'or status (queued, sending, delivered, partially_delivered or failed). Returns summaries only; call get_notification with an id for the delivery timeline. ' +
        'Results are paginated: if more exist the result states a cursor to pass back as `cursor`. ' +
        'An empty result is not an error, it means nothing matched.',
      inputSchema,
      outputSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ status, ...filters }): Promise<CallToolResult> => {
      try {
        // The API stores statuses upper case but returns them lower case, and filters on the raw
        // query value (notifications.service.ts findAll), so a lower-case filter matches nothing.
        const result = await client.notifications.list(
          status === undefined ? filters : { ...filters, status: status.toUpperCase() },
        )
        return {
          content: [{ type: 'text', text: summarize(result) }],
          structuredContent: result as unknown as Record<string, unknown>,
        }
      } catch (e) {
        return toolError(e, { tool: TOOL })
      }
    },
  )
}
