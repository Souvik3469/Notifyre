import { McpServer } from '@modelcontextprotocol/server'
import { NotifyreApiError } from '@notifyre/sdk'
import type { Notifyre, AnalyticsOverview } from '@notifyre/sdk'
import { registerGetAnalyticsOverview, inputSchema } from './get-analytics-overview'
import { callTool } from '../test-support/call-tool'

function setup(overview: jest.Mock): McpServer {
  const server = new McpServer({ name: 't', version: '0.0.0' })
  registerGetAnalyticsOverview(server, { analytics: { overview } } as unknown as Notifyre)
  return server
}

const result: AnalyticsOverview = {
  period: { from: '2026-10-01T00:00:00.000Z', to: '2026-10-08T00:00:00.000Z' },
  totals: { sent: 10, delivered: 8, failed: 2, deliveryRate: 0.8 },
  byChannel: { email: { sent: 6, delivered: 5, failed: 1 }, inapp: { sent: 4, delivered: 3, failed: 1 } },
}

describe('get_analytics_overview', () => {
  test('forwards filters and returns structuredContent', async () => {
    const overview = jest.fn().mockResolvedValue(result)
    const out = await callTool(setup(overview), 'get_analytics_overview', {
      from: '2026-10-01T00:00:00.000Z',
      channel: 'email',
    })
    expect(overview).toHaveBeenCalledWith({ from: '2026-10-01T00:00:00.000Z', channel: 'email' })
    expect(out.isError).toBe(false)
    expect(out.structuredContent).toEqual(result)
  })

  test('text gives totals, percentage rate and per-channel breakdown', async () => {
    const out = await callTool(setup(jest.fn().mockResolvedValue(result)), 'get_analytics_overview', {})
    expect(out.text).toContain('80%')
    expect(out.text).toContain('sent 10')
    expect(out.text).toContain('email')
    expect(out.text).toContain('inapp')
    expect(out.text).toMatch(/bounced/i)
  })

  test('zero activity does not read as a fault', async () => {
    const empty: AnalyticsOverview = {
      period: result.period,
      totals: { sent: 0, delivered: 0, failed: 0, deliveryRate: 0 },
      byChannel: {},
    }
    const out = await callTool(setup(jest.fn().mockResolvedValue(empty)), 'get_analytics_overview', {})
    expect(out.text).toMatch(/no delivery activity/i)
    expect(out.isError).toBe(false)
  })

  test('rejects an unknown channel', () => {
    expect(inputSchema.safeParse({ channel: 'fax' }).success).toBe(false)
  })

  test('an SDK rejection returns isError', async () => {
    const overview = jest.fn().mockRejectedValue(new NotifyreApiError(400, 'VALIDATION_ERROR', 'bad'))
    const out = await callTool(setup(overview), 'get_analytics_overview', {})
    expect(out.isError).toBe(true)
  })
})
