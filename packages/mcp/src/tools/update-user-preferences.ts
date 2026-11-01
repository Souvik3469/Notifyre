import type { McpServer, CallToolResult } from '@modelcontextprotocol/server'
import type { Notifyre, PreferenceEntry } from '@notifyre/sdk'
import { z } from 'zod'
import { toolError } from '../errors'

const TOOL = 'update_user_preferences'

export const inputSchema = z.strictObject({
  userId: z.string().min(1).describe('The end-user id whose preferences to change.'),
  preferences: z
    .array(
      z.strictObject({
        notificationType: z
          .string()
          .min(1)
          .describe('Notification type the rule applies to, or "*" for all types. A specific type overrides "*".'),
        channel: z.enum(['email', 'inapp', 'push', 'sms']).describe('Channel the rule applies to.'),
        enabled: z.boolean().describe('true to allow this channel for that type, false to turn it off.'),
        frequency: z
          .enum(['INSTANT', 'DIGEST'])
          .optional()
          .describe('INSTANT (default) sends immediately; DIGEST batches into a periodic summary.'),
      }),
    )
    .min(1)
    .describe('The rules to write. At least one. Only these (notificationType, channel) rows are changed.'),
})

export const outputSchema = z.object({
  userId: z.string().describe('The user id updated.'),
  updated: z.number().describe('Number of rules written.'),
})

function summarize(userId: string, updated: number, rules: PreferenceEntry[]): string {
  const parts = [
    `Updated ${updated} rule${updated === 1 ? '' : 's'} for user ${userId}. ` +
      'All other rules for this user were left untouched. Call get_user_preferences to see the full set.',
  ]
  if (rules.some((r) => r.channel === 'push' || r.channel === 'sms')) {
    parts.push('Note: push and sms rules currently have no effect, because only email and inapp have delivery providers.')
  }
  if (rules.some((r) => r.notificationType === '*')) {
    parts.push(
      'Note: a "*" change can take up to 5 minutes to apply to specific notification types whose ' +
        'preferences were recently cached; other changes apply from the next send.',
    )
  }
  return parts.join(' ')
}

export function registerUpdateUserPreferences(server: McpServer, client: Notifyre): void {
  server.registerTool(
    TOOL,
    {
      title: 'Update user preferences',
      description:
        'Change which channels a real end user receives notifications on. This changes what a real end ' +
        'user receives. Use it only when the user, or someone acting for that end user, explicitly asked ' +
        'to change their notification preferences, never to get a particular notification through to ' +
        'someone who has opted out: an opt-out is the end user\'s own choice. It affects only the ' +
        '(notificationType, channel) rows named in the call and leaves all others untouched; it does not ' +
        'replace the whole set, so include only the rules you were asked to change. At least one rule is ' +
        'required. A specific type overrides a "*" rule for the same channel; a channel with no rule is ' +
        'enabled. Only email and inapp have delivery providers, so push and sms rules currently have no ' +
        'effect. A write applies from the next send, except a "*" write can leave specific types cached ' +
        'with the old value for up to 5 minutes.',
      inputSchema,
      outputSchema,
      // destructiveHint: an upsert overwrites a rule the end user already recorded, which MCP does not
      // count as an "additive" update. Writing the same rules twice is a no-op, hence idempotentHint.
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    },
    async ({ userId, preferences }): Promise<CallToolResult> => {
      try {
        const result = await client.preferences.set(userId, preferences)
        return {
          content: [{ type: 'text', text: summarize(result.userId, result.updated, preferences) }],
          structuredContent: { ...result } as unknown as Record<string, unknown>,
        }
      } catch (e) {
        return toolError(e, { tool: TOOL })
      }
    },
  )
}
