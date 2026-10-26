import type { McpServer, CallToolResult } from '@modelcontextprotocol/server'
import type { Notifyre, NotificationDetail } from '@notifyre/sdk'
import { z } from 'zod'
import { toolError } from '../errors'

const TOOL = 'get_notification'

export const inputSchema = z.strictObject({
  notificationId: z
    .string()
    .min(1)
    .describe(
      'The notification id, as returned by send_notification (notificationId) or list_notifications (id).',
    ),
})

const timelineEntrySchema = z.object({
  channel: z.string().describe('Channel the attempt was made on: email, inapp, push or sms.'),
  status: z
    .string()
    .describe(
      'Outcome of this delivery step: queued, sending, delivered, failed or bounced. The delivery ' +
        'worker currently writes sending, delivered and failed.',
    ),
  provider: z.string().nullable().describe('Provider that handled it, or null if none.'),
  providerMsgId: z.string().nullable().describe('Provider-side message id, or null.'),
  durationMs: z.number().nullable().describe('How long the attempt took in milliseconds, or null.'),
  attempt: z.number().describe('Attempt number, starting at 1.'),
  errorCode: z.string().nullable().describe('Error code if the attempt failed, otherwise null.'),
  errorMessage: z.string().nullable().describe('Error message if the attempt failed, otherwise null.'),
  timestamp: z.string().describe('ISO 8601 time of this step.'),
})

export const outputSchema = z.object({
  id: z.string().describe('Notification id.'),
  userId: z.string().describe('Recipient user id.'),
  type: z.string().describe('Notification type, e.g. order.shipped.'),
  templateId: z.string().nullable().describe('Template used, or null if none.'),
  status: z
    .string()
    .describe(
      'Overall status: queued, sending, delivered, partially_delivered (some channels delivered, some ' +
        'failed) or failed. queued and sending are normal.',
    ),
  channels: z.array(z.string()).describe('Channels this notification was routed to.'),
  data: z.record(z.string(), z.unknown()).describe('The data payload the notification was sent with.'),
  createdAt: z.string().describe('ISO 8601 creation time.'),
  scheduledAt: z.string().nullable().describe('ISO 8601 scheduled delivery time, or null if immediate.'),
  deliveryTimeline: z
    .array(timelineEntrySchema)
    .describe('Chronological delivery attempts. Empty if nothing has been attempted yet.'),
})

const OPT_OUT_TEXT =
  'No channel was attempted for this notification, so nothing was delivered. The most likely cause is ' +
  'that the recipient has opted out of every channel this notification could use (or no channel ' +
  'resolved for it). This reflects the recipient\'s own preference, not a fault: report it to the ' +
  'user. Do NOT call update_user_preferences to turn a channel back on in order to get the message ' +
  'through; that would override the recipient\'s choice.'

const NO_POLLING =
  'Do not poll this notification repeatedly; check it at most once more, and only if the user asked for confirmation.'

function queuedText(n: NotificationDetail): string {
  const digest =
    'every channel was deferred to a digest, in which case this notification stays queued ' +
    'permanently and its delivery appears as a separate digest-summary notification for the same ' +
    'user, findable with list_notifications. '
  if (n.scheduledAt && new Date(n.scheduledAt).getTime() > Date.now()) {
    return (
      `Status "queued" is a normal state, not an error. It is scheduled for ${n.scheduledAt} and has ` +
      'not been sent yet; that is expected. After that time, if every channel was deferred to a digest, ' +
      'this notification stays queued permanently and its delivery appears as a separate ' +
      'digest-summary notification for the same user, findable with list_notifications. ' +
      NO_POLLING
    )
  }
  return `Status "queued" is a normal state, not an error. It has not been processed yet and is still in the queue, or ${digest}${NO_POLLING}`
}

type TimelineEntry = NotificationDetail['deliveryTimeline'][number]

function failureLine(e: TimelineEntry): string {
  return (
    `- ${e.channel} (attempt ${e.attempt}): ${e.errorMessage ?? 'no error message'}` +
    (e.errorCode ? ` [${e.errorCode}]` : '')
  )
}

function timelineLine(e: TimelineEntry): string {
  return e.status === 'failed' ? failureLine(e) : `- ${e.channel}: ${e.status}`
}

// Queued and sending texts don't list the timeline, so any failed step would otherwise be hidden.
function failedSoFar(n: NotificationDetail): string {
  const failures = n.deliveryTimeline.filter((e) => e.status === 'failed').map(failureLine)
  return failures.length ? `\nFailed attempts so far:\n${failures.join('\n')}` : ''
}

function summarize(n: NotificationDetail): string {
  const head = `Notification ${n.id} to user ${n.userId} (type ${n.type}) has status "${n.status}".`
  if (n.status === 'failed') {
    if (n.deliveryTimeline.length === 0) return `${head}\n${OPT_OUT_TEXT}`
    const failures = n.deliveryTimeline.filter((e) => e.status === 'failed').map(failureLine)
    return `${head}\nDelivery failed:\n${failures.join('\n') || '- see deliveryTimeline in the structured result'}`
  }
  if (n.status === 'queued') return `${head}\n${queuedText(n)}${failedSoFar(n)}`
  if (n.status === 'sending') {
    return `${head} Delivery is in progress, which is normal and not an error. Do not poll repeatedly; check at most once more, and only if the user asked for confirmation.${failedSoFar(n)}`
  }
  const steps = n.deliveryTimeline.map(timelineLine).join('\n')
  return steps ? `${head}\nDelivery timeline:\n${steps}` : head
}

export function registerGetNotification(server: McpServer, client: Notifyre): void {
  server.registerTool(
    TOOL,
    {
      title: 'Get notification',
      description:
        'Look up one notification by id and return its status (queued, sending, delivered, ' +
        'partially_delivered or failed) and full delivery timeline (every ' +
        'channel attempt with outcome and any error). Use it to check whether a notification was ' +
        'delivered. Status "queued" is a normal, non-error state that can mean: not processed yet; ' +
        'scheduled for a later scheduledAt; or every channel was deferred to a digest, in which case ' +
        'this notification stays queued permanently and its delivery shows up as a separate ' +
        'digest-summary notification for the same user (find it with list_notifications). Do not poll ' +
        'a queued notification repeatedly; check it at most once more, and only if the user asked for ' +
        'confirmation. Status "failed" with an ' +
        'empty timeline means no channel was attempted, usually because the recipient opted out.',
      inputSchema,
      outputSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ notificationId }): Promise<CallToolResult> => {
      try {
        const notification = await client.notifications.get(notificationId)
        return {
          content: [{ type: 'text', text: summarize(notification) }],
          structuredContent: notification as unknown as Record<string, unknown>,
        }
      } catch (e) {
        return toolError(e, { tool: TOOL })
      }
    },
  )
}
