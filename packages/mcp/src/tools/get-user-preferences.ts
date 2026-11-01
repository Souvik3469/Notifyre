import type { McpServer, CallToolResult } from '@modelcontextprotocol/server'
import type { Notifyre, GetPreferencesResult } from '@notifyre/sdk'
import { z } from 'zod'
import { toolError } from '../errors'

const TOOL = 'get_user_preferences'

export const inputSchema = z.strictObject({
  userId: z.string().min(1).describe('The end-user id (the same userId used with send_notification).'),
})

export const outputSchema = z.object({
  userId: z.string().describe('The user id queried.'),
  preferences: z
    .array(
      z.object({
        notificationType: z.string().describe('Notification type the rule applies to, or "*" for all types.'),
        channel: z.enum(['email', 'inapp', 'push', 'sms']).describe('Channel the rule applies to.'),
        enabled: z.boolean().describe('Whether this channel is enabled for that type.'),
        frequency: z
          .enum(['INSTANT', 'DIGEST'])
          .optional()
          .describe('INSTANT sends immediately; DIGEST batches into a periodic summary. Absent means INSTANT.'),
      }),
    )
    .describe('Explicit preference rules only. Empty means the user has set none.'),
})

const EMPTY_TEXT =
  'User has no explicit preference rules. Every channel is enabled by default for every ' +
  'notification type, so notifications go to the project\'s default channels (only email and inapp ' +
  'have delivery providers). This is the normal state, not a restriction.'

function summarize(r: GetPreferencesResult): string {
  if (r.preferences.length === 0) return `${r.userId}: ${EMPTY_TEXT}`
  const lines = r.preferences.map(
    (p) =>
      `- type ${p.notificationType} | ${p.channel} | ${p.enabled ? 'enabled' : 'off'} | ${p.frequency ?? 'INSTANT'}`,
  )
  return (
    `Preference rules for user ${r.userId} (type | channel | state | frequency):\n${lines.join('\n')}\n` +
    'How rules apply: for each channel, a rule for the specific notification type overrides a "*" ' +
    '(all types) rule; a channel with no applicable rule is enabled by default. DIGEST batches that ' +
    'channel into a periodic summary instead of sending immediately. Only email and inapp have ' +
    'delivery providers today, so push and sms rules currently have no effect.'
  )
}

export function registerGetUserPreferences(server: McpServer, client: Notifyre): void {
  server.registerTool(
    TOOL,
    {
      title: 'Get user preferences',
      description:
        'Read the explicit channel preference rules an end-user has set (per notification type and ' +
        'channel, with INSTANT or DIGEST frequency). Only explicit rules are returned: a channel with ' +
        'no rule defaults to ENABLED, so an empty list means every channel is on, NOT that the user ' +
        'opted out. A rule for a specific type overrides a "*" (all types) rule. Use it to understand ' +
        'why a notification did or did not reach a channel.',
      inputSchema,
      outputSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ userId }): Promise<CallToolResult> => {
      try {
        const result = await client.preferences.get(userId)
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
