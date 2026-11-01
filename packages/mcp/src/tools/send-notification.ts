import type { McpServer, CallToolResult } from '@modelcontextprotocol/server'
import type { Notifyre, SendNotificationResult } from '@notifyre/sdk'
import { z } from 'zod'
import { toolError } from '../errors'
import { deriveIdempotencyKey } from '../idempotency'

const TOOL = 'send_notification'

// These mirror apps/api's send-notification.dto.ts so a model gets a schema error naming the limit.
const MAX_USER_ID_LENGTH = 255
const MAX_TYPE_LENGTH = 100
const MAX_IDEMPOTENCY_KEY_LENGTH = 255

export const inputSchema = z.strictObject({
  userId: z
    .string()
    .min(1)
    .max(MAX_USER_ID_LENGTH)
    .describe('The recipient end-user id, the same id used in get_user_preferences. 1-255 characters.'),
  type: z
    .string()
    .min(1)
    .max(MAX_TYPE_LENGTH)
    .describe('The notification type, e.g. "order.shipped". Preference rules match on it. 1-100 characters.'),
  data: z
    .record(z.string(), z.unknown())
    .describe(
      'With templateId: the values for the template\'s {{variables}}; supply every variable get_template lists. ' +
        'Without templateId: the inline content, using the keys emailSubject, emailHtml (email) and ' +
        'inappTitle, inappBody (in-app). For email delivery the recipient\'s email address must be in ' +
        'data.email, with or without a template. Keep the whole request under 100KB.',
    ),
  templateId: z
    .string()
    .optional()
    .describe('Id of a template from list_templates. Omit to send inline content in `data`.'),
  scheduledAt: z
    .iso
    .datetime({ offset: true })
    .optional()
    .describe('ISO 8601 time to deliver at (e.g. 2026-11-01T09:00:00Z). Omit to send now. A past time sends immediately.'),
  idempotencyKey: z
    .string()
    .min(1)
    .max(MAX_IDEMPOTENCY_KEY_LENGTH)
    .optional()
    .describe(
      'Optional. Omit it and one is derived from the content plus the current UTC date. Pass one only for a ' +
        'real business identifier (e.g. an order id). 1-255 characters. Never reuse it for a different notification.',
    ),
})

export const outputSchema = z.object({
  notificationId: z.string().describe('Id of the notification (the original one, if duplicate is true).'),
  status: z.string().describe('Current status of that notification, e.g. "queued". Not a delivery confirmation.'),
  channels: z.array(z.string()).describe('Channels the notification was routed to.'),
  duplicate: z
    .boolean()
    .describe('True if this request matched an earlier send with the same idempotency key; nothing new was sent.'),
  scheduledAt: z.string().nullable().describe('ISO 8601 delivery time if scheduled, otherwise null.'),
})

function summarize(r: SendNotificationResult): string {
  const channels = r.channels.length ? r.channels.join(', ') : 'none yet'
  if (r.duplicate) {
    const head =
      `This request matched an earlier send with the same idempotency key, so nothing new was sent. ` +
      `The original notification is ${r.notificationId}; the original notification's current status is "${r.status}". `
    const next =
      r.status === 'failed'
        ? 'Call get_notification on it for the cause. If it failed with no delivery attempts, that is the ' +
          'recipient\'s opt-out: report it and do not resend. If it was a delivery failure and the user wants ' +
          'it retried, send it again with a new explicit idempotencyKey. '
        : 'Do not send it again. '
    return (
      head +
      next +
      'If you meant a different notification, this key was reused: send that one with a distinct idempotency key.'
    )
  }
  const when = r.scheduledAt ? ` It is scheduled for ${r.scheduledAt}.` : ''
  return (
    `Notification ${r.notificationId} was accepted for delivery with status "${r.status}" ` +
    `(channels: ${channels}).${when} Acceptance is not proof the recipient received it. ` +
    'Do not send it again. Only if the user asked to confirm delivery, call get_notification ' +
    'once, after a delay, to check delivery status; never poll.'
  )
}

export function registerSendNotification(server: McpServer, client: Notifyre): void {
  server.registerTool(
    TOOL,
    {
      title: 'Send notification',
      description:
        'Send a notification to a real end user. This has real-world effects: it reaches a person. ' +
        'The request is accepted for delivery and processed asynchronously; the result reports acceptance ' +
        'and a status, not delivery. Delivery always follows the recipient\'s own preferences, and this ' +
        'tool deliberately cannot force a channel, so a user who opted out of a channel will not be sent ' +
        'on it (use get_user_preferences to see their rules). Choose the `type` that genuinely describes ' +
        'the notification, and never use a different `type` or `userId` to get around a recipient\'s ' +
        'preference rule. If the recipient has opted out of every ' +
        'channel the send is still accepted, but the notification later ends as failed with no delivery ' +
        'attempts; that is the end user\'s choice, so report it and never change their preferences or ' +
        'resend to get around it. Email delivery requires the recipient\'s email address in data.email, ' +
        'whether or not a template is used; without it the notification is accepted but later fails. ' +
        'Content: with templateId, call get_template first and supply every variable it lists in `data`, ' +
        'because a variable you omit silently renders as empty text with no error. Without templateId, put ' +
        'inline content in `data` as emailSubject, emailHtml, inappTitle, inappBody. ' +
        'Idempotency: if idempotencyKey is omitted it is derived from the content plus the current UTC ' +
        'date, so an identical retry the same day is safely deduplicated (the original is returned with ' +
        'duplicate: true) and an identical send on a later day goes out as new. Pass an explicit ' +
        'idempotencyKey only when you have a real business identifier (e.g. an order id); an explicit key ' +
        'must never be reused for a different notification, and the API rejects a key reused after 24 hours. ' +
        'After a successful call do not send again. To check delivery status, call get_notification at ' +
        'most once, after a delay, and only if the user asked; never poll.',
      inputSchema,
      outputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ userId, type, data, templateId, scheduledAt, idempotencyKey }): Promise<CallToolResult> => {
      try {
        const content = { userId, type, data, templateId, scheduledAt }
        const result = await client.notifications.send({
          ...content,
          idempotencyKey: idempotencyKey ?? deriveIdempotencyKey(content),
        })
        return {
          content: [{ type: 'text', text: summarize(result) }],
          structuredContent: { ...result } as unknown as Record<string, unknown>,
        }
      } catch (e) {
        return toolError(e, { tool: TOOL, isSend: true, explicitIdempotencyKey: idempotencyKey !== undefined })
      }
    },
  )
}
