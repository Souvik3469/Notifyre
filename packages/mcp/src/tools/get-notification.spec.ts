import { McpServer } from '@modelcontextprotocol/server'
import { NotifyreApiError } from '@notifyre/sdk'
import type { Notifyre, NotificationDetail } from '@notifyre/sdk'
import { registerGetNotification } from './get-notification'
import { callTool } from '../test-support/call-tool'
import { listRegisteredTools } from '../test-support/list-tools'

function detail(overrides: Partial<NotificationDetail> = {}): NotificationDetail {
  return {
    id: 'n1',
    userId: 'u1',
    type: 'order.shipped',
    templateId: null,
    status: 'delivered',
    channels: ['email'],
    data: { orderId: 7 },
    createdAt: '2026-10-01T00:00:00.000Z',
    scheduledAt: null,
    deliveryTimeline: [
      {
        channel: 'email',
        status: 'delivered',
        provider: 'resend',
        providerMsgId: 'm1',
        durationMs: 120,
        attempt: 1,
        errorCode: null,
        errorMessage: null,
        timestamp: '2026-10-01T00:00:01.000Z',
      },
    ],
    ...overrides,
  }
}

function setup(get: jest.Mock): McpServer {
  const server = new McpServer({ name: 't', version: '0.0.0' })
  registerGetNotification(server, { notifications: { get } } as unknown as Notifyre)
  return server
}

describe('get_notification', () => {
  test('returns structuredContent matching the SDK response', async () => {
    const get = jest.fn().mockResolvedValue(detail())
    const out = await callTool(setup(get), 'get_notification', { notificationId: 'n1' })
    expect(get).toHaveBeenCalledWith('n1')
    expect(out.isError).toBe(false)
    expect(out.structuredContent).toEqual(detail())
    expect(out.text).toMatch(/delivered/)
  })

  test('an SDK rejection returns isError', async () => {
    const get = jest.fn().mockRejectedValue(new NotifyreApiError(404, 'NOT_FOUND', 'nope'))
    const out = await callTool(setup(get), 'get_notification', { notificationId: 'n1' })
    expect(out.isError).toBe(true)
  })

  test('queued text is not a poll-again prompt and explains the digest case', async () => {
    const get = jest.fn().mockResolvedValue(detail({ status: 'queued', deliveryTimeline: [] }))
    const out = await callTool(setup(get), 'get_notification', { notificationId: 'n1' })
    expect(out.isError).toBe(false)
    expect(out.text).toMatch(/queued/i)
    expect(out.text).toMatch(/not an error|normal/i)
    expect(out.text).not.toMatch(/check again shortly/i)
    expect(out.text).toMatch(/digest/i)
    expect(out.text).toMatch(/list_notifications/)
    expect(out.text).toMatch(/do not poll|not.*repeatedly/i)
  })

  test('queued with a future scheduledAt says it is scheduled, with the time', async () => {
    const at = new Date(Date.now() + 3600_000).toISOString()
    const get = jest
      .fn()
      .mockResolvedValue(detail({ status: 'queued', deliveryTimeline: [], scheduledAt: at }))
    const out = await callTool(setup(get), 'get_notification', { notificationId: 'n1' })
    expect(out.text).toMatch(/scheduled/i)
    expect(out.text).toContain(at)
    expect(out.text).toMatch(/do not poll|not.*repeatedly/i)
  })

  test('failed with an empty timeline reports an opt-out and forbids overriding preferences', async () => {
    const get = jest.fn().mockResolvedValue(detail({ status: 'failed', deliveryTimeline: [] }))
    const out = await callTool(setup(get), 'get_notification', { notificationId: 'n1' })
    expect(out.isError).toBe(false)
    expect(out.text).toMatch(/no channel was attempted/i)
    expect(out.text).toMatch(/opted out/i)
    expect(out.text).toMatch(/do not.*update_user_preferences/i)
  })

  test('failed with timeline entries surfaces each failed channel and message', async () => {
    const get = jest.fn().mockResolvedValue(
      detail({
        status: 'failed',
        deliveryTimeline: [
          {
            channel: 'email',
            status: 'failed',
            provider: 'resend',
            providerMsgId: null,
            durationMs: 50,
            attempt: 3,
            errorCode: 'PROVIDER_ERROR',
            errorMessage: 'mailbox full',
            timestamp: '2026-10-01T00:00:02.000Z',
          },
        ],
      }),
    )
    const out = await callTool(setup(get), 'get_notification', { notificationId: 'n1' })
    expect(out.isError).toBe(false)
    expect(out.text).toMatch(/email/)
    expect(out.text).toMatch(/mailbox full/)
    expect(out.text).not.toMatch(/opted out/i)
  })

  test('rejects an unlisted argument at call time, naming it, without calling the SDK', async () => {
    const get = jest.fn().mockResolvedValue(detail())
    const out = await callTool(setup(get), 'get_notification', { notificationId: 'n1', extra: 1 })
    expect(out.isError).toBe(true)
    expect(out.text).toMatch(/^Input validation error: Invalid arguments for tool get_notification/)
    expect(out.text).toContain('extra')
    expect(out.structuredContent).toBeUndefined()
    expect(get).not.toHaveBeenCalled()
  })

  test('partially_delivered surfaces each failed channel with its error message and code', async () => {
    const get = jest.fn().mockResolvedValue(
      detail({
        status: 'partially_delivered',
        channels: ['email', 'inapp'],
        deliveryTimeline: [
          {
            channel: 'inapp', status: 'delivered', provider: 'socket', providerMsgId: 'n1', durationMs: 3,
            attempt: 1, errorCode: null, errorMessage: null, timestamp: '2026-10-01T00:00:01.000Z',
          },
          {
            channel: 'email', status: 'failed', provider: 'resend', providerMsgId: null, durationMs: 1,
            attempt: 1, errorCode: 'PROVIDER_ERROR', errorMessage: 'Email channel requires data.email field',
            timestamp: '2026-10-01T00:00:01.000Z',
          },
        ],
      }),
    )
    const out = await callTool(setup(get), 'get_notification', { notificationId: 'n1' })
    expect(out.isError).toBe(false)
    expect(out.text).toContain('- inapp: delivered')
    expect(out.text).toContain('- email (attempt 1): Email channel requires data.email field [PROVIDER_ERROR]')
  })

  test('a delivered notification with a failed timeline entry still shows the failure cause', async () => {
    const get = jest.fn().mockResolvedValue(
      detail({
        deliveryTimeline: [
          {
            channel: 'email', status: 'failed', provider: 'resend', providerMsgId: null, durationMs: 1,
            attempt: 1, errorCode: null, errorMessage: 'temporary failure', timestamp: '2026-10-01T00:00:01.000Z',
          },
          {
            channel: 'email', status: 'delivered', provider: 'resend', providerMsgId: 'm1', durationMs: 5,
            attempt: 2, errorCode: null, errorMessage: null, timestamp: '2026-10-01T00:00:02.000Z',
          },
        ],
      }),
    )
    const out = await callTool(setup(get), 'get_notification', { notificationId: 'n1' })
    expect(out.text).toContain('- email (attempt 1): temporary failure')
    expect(out.text).toContain('- email: delivered')
  })

  test('sending with an earlier failed attempt still shows the failure cause', async () => {
    const get = jest.fn().mockResolvedValue(
      detail({
        status: 'sending',
        deliveryTimeline: [
          {
            channel: 'email', status: 'failed', provider: 'resend', providerMsgId: null, durationMs: 1,
            attempt: 1, errorCode: 'PROVIDER_ERROR', errorMessage: 'rate limited by provider',
            timestamp: '2026-10-01T00:00:01.000Z',
          },
        ],
      }),
    )
    const out = await callTool(setup(get), 'get_notification', { notificationId: 'n1' })
    expect(out.text).toMatch(/in progress/i)
    expect(out.text).toContain('- email (attempt 1): rate limited by provider [PROVIDER_ERROR]')
  })

  test('the timeline status field enumerates the delivery-step values', async () => {
    const tools = await listRegisteredTools(setup(jest.fn()))
    const schema = tools.find((t) => t.name === 'get_notification')?.outputSchema as {
      properties: { deliveryTimeline: { items: { properties: { status: { description?: string } } } } }
    }
    const d = schema.properties.deliveryTimeline.items.properties.status.description ?? ''
    for (const v of ['queued', 'sending', 'delivered', 'failed', 'bounced']) expect(d).toContain(v)
  })
})
