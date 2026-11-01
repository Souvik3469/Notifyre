import type { McpServer, CallToolResult } from '@modelcontextprotocol/server'
import type { Notifyre, AnalyticsOverview } from '@notifyre/sdk'
import { z } from 'zod'
import { toolError } from '../errors'

const TOOL = 'get_analytics_overview'

export const inputSchema = z.strictObject({
  from: z
    .string()
    .min(1)
    .optional()
    .describe('Start of the period, ISO 8601, e.g. 2026-10-01T00:00:00.000Z. Omit for the API default period.'),
  to: z
    .string()
    .min(1)
    .optional()
    .describe('End of the period, ISO 8601, e.g. 2026-10-08T00:00:00.000Z. Omit for the API default.'),
  channel: z
    .enum(['email', 'inapp', 'push', 'sms'])
    .optional()
    .describe('Only count deliveries on this channel.'),
})

const counts = z.object({
  sent: z.number().describe('Terminal delivery attempts.'),
  delivered: z.number().describe('Successfully delivered.'),
  failed: z.number().describe('Failed (bounces are counted as failed).'),
})

export const outputSchema = z.object({
  period: z.object({ from: z.string().describe('ISO 8601.'), to: z.string().describe('ISO 8601.') }).describe('Period covered.'),
  totals: counts
    .extend({ deliveryRate: z.number().describe('delivered / sent as a 0 to 1 fraction.') })
    .describe('Totals across all channels in the period.'),
  byChannel: z.record(z.string(), counts).describe('Counts per channel; channels with no activity are absent.'),
})

function summarize(o: AnalyticsOverview): string {
  const { totals } = o
  const period = `Delivery analytics from ${o.period.from} to ${o.period.to}`
  if (totals.sent === 0) return `${period}: no delivery activity in this period.`
  const pct = `${Math.round(totals.deliveryRate * 1000) / 10}%`
  const channels = Object.entries(o.byChannel)
    .map(([c, v]) => `- ${c}: sent ${v.sent}, delivered ${v.delivered}, failed ${v.failed}`)
    .join('\n')
  return (
    `${period}:\nTotals: sent ${totals.sent}, delivered ${totals.delivered}, failed ${totals.failed}; ` +
    `delivery rate ${pct}.\nBy channel:\n${channels}\n` +
    'Counts are terminal delivery events only; bounced deliveries are counted as failed.'
  )
}

export function registerGetAnalyticsOverview(server: McpServer, client: Notifyre): void {
  server.registerTool(
    TOOL,
    {
      title: 'Get analytics overview',
      description:
        'Delivery totals for this project over a period: sent, delivered, failed, delivery rate, ' +
        'and a per-channel breakdown. Optionally restrict by from/to (ISO 8601) and channel. Counts ' +
        'terminal delivery events only; bounced is folded into failed. Zero activity is a valid ' +
        'result, not an error.',
      inputSchema,
      outputSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args): Promise<CallToolResult> => {
      try {
        const result = await client.analytics.overview(args)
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
