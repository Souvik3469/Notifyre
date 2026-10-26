import { McpServer } from '@modelcontextprotocol/server'
import { NotifyreApiError } from '@notifyre/sdk'
import type { Notifyre, SendNotificationResult } from '@notifyre/sdk'
import { registerSendNotification } from './send-notification'
import { callTool } from '../test-support/call-tool'
import { listRegisteredTools } from '../test-support/list-tools'

function setup(send: jest.Mock): McpServer {
  const server = new McpServer({ name: 't', version: '0.0.0' })
  registerSendNotification(server, { notifications: { send } } as unknown as Notifyre)
  return server
}

const accepted: SendNotificationResult = {
  notificationId: 'n1', status: 'queued', channels: ['email'], duplicate: false, scheduledAt: null,
}

function ok(result: SendNotificationResult = accepted): jest.Mock {
  return jest.fn().mockResolvedValue(result)
}

describe('send_notification', () => {
  test('derives an idempotency key when none is given', async () => {
    const send = ok()
    await callTool(setup(send), 'send_notification', { userId: 'u1', type: 'build.done', data: {} })
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: expect.stringMatching(/^mcp-/) }),
    )
  })

  test('passes an explicit idempotency key through unchanged', async () => {
    const send = ok()
    await callTool(setup(send), 'send_notification', { userId: 'u1', type: 'x', data: {}, idempotencyKey: 'order_42' })
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: 'order_42' }))
  })

  test('never passes channels to the SDK, even if a caller supplies them', async () => {
    const send = ok()
    const out = await callTool(setup(send), 'send_notification', { userId: 'u1', type: 'x', data: {}, channels: ['sms'] })
    expect(out.isError).toBe(false)
    expect(send).toHaveBeenCalledTimes(1)
    for (const call of send.mock.calls) expect(call[0]).not.toHaveProperty('channels')
  })

  test('the listed input schema has no channels property', async () => {
    const tools = await listRegisteredTools(setup(ok()))
    const tool = tools.find((t) => t.name === 'send_notification')
    expect(tool?.inputSchema.properties).toBeDefined()
    expect(tool?.inputSchema.properties).not.toHaveProperty('channels')
  })

  test('passes templateId and scheduledAt through', async () => {
    const send = ok()
    await callTool(setup(send), 'send_notification', {
      userId: 'u1', type: 'x', data: { a: 1 }, templateId: 't1', scheduledAt: '2030-01-01T00:00:00Z',
    })
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ templateId: 't1', scheduledAt: '2030-01-01T00:00:00Z', data: { a: 1 } }),
    )
  })

  test('describes a 202 as accepted for delivery, never delivered', async () => {
    const out = await callTool(setup(ok()), 'send_notification', { userId: 'u1', type: 'x', data: {} })
    expect(out.isError).toBe(false)
    expect(out.text).toMatch(/accepted for delivery/i)
    expect(out.text).not.toMatch(/\bdelivered\b/i)
    expect(out.text).toContain('queued')
    expect(out.text).toContain('n1')
    expect(out.text).toMatch(/get_notification/)
    expect(out.text).toMatch(/only if the user asked/i)
    expect(out.structuredContent).toEqual(accepted)
  })

  test('mentions a scheduled time', async () => {
    const out = await callTool(
      setup(ok({ ...accepted, scheduledAt: '2030-01-01T00:00:00.000Z' })),
      'send_notification',
      { userId: 'u1', type: 'x', data: {}, scheduledAt: '2030-01-01T00:00:00Z' },
    )
    expect(out.text).toContain('2030-01-01T00:00:00.000Z')
  })

  test('surfaces the duplicate flag with the original id and status, and says nothing new was sent', async () => {
    const out = await callTool(
      setup(ok({ ...accepted, notificationId: 'orig', status: 'delivered', duplicate: true })),
      'send_notification',
      { userId: 'u1', type: 'x', data: {} },
    )
    expect(out.text).toMatch(/same idempotency key/i)
    expect(out.text).toMatch(/nothing new was sent/i)
    expect(out.text).toContain('orig')
    expect(out.text).toContain('the original notification\'s current status is "delivered"')
    expect(out.text).not.toMatch(/accepted for delivery/i)
  })

  test('mirrors API limits in the schema', async () => {
    const send = ok()
    const server = setup(send)
    const bad = [
      { userId: '', type: 'x', data: {} },
      { userId: 'u'.repeat(256), type: 'x', data: {} },
      { userId: 'u', type: '', data: {} },
      { userId: 'u', type: 'x'.repeat(101), data: {} },
      { userId: 'u', type: 'x', data: {}, idempotencyKey: '' },
      { userId: 'u', type: 'x', data: {}, idempotencyKey: 'k'.repeat(256) },
      { userId: 'u', type: 'x', data: {}, scheduledAt: 'tomorrow' },
    ]
    for (const args of bad) {
      const out = await callTool(server, 'send_notification', args)
      expect(out.isError).toBe(true)
    }
    expect(send).not.toHaveBeenCalled()
  })

  test('description steers the model on preferences, templates, and idempotency', async () => {
    const tools = await listRegisteredTools(setup(ok()))
    const d = tools.find((t) => t.name === 'send_notification')?.description ?? ''
    expect(d).toMatch(/preferences/i)
    expect(d).toMatch(/cannot force a channel/i)
    expect(d).toMatch(/get_template/)
    expect(d).toMatch(/data\.email/)
    expect(d).toMatch(/whether or not a template/i)
    expect(d).not.toMatch(/call fails/i)
    expect(d).toMatch(/still accepted/i)
    expect(d).toMatch(/never change their preferences or resend/i)
    expect(d).toMatch(/UTC date/)
    expect(d).toMatch(/never be reused/i)
  })

  test('the data field describes data.email', async () => {
    const tools = await listRegisteredTools(setup(ok()))
    const props = tools.find((t) => t.name === 'send_notification')?.inputSchema.properties as
      Record<string, { description?: string }>
    expect(props.data.description).toMatch(/data\.email/)
  })

  test('an SDK rejection returns isError with the send caveat for unknown outcomes', async () => {
    const send = jest.fn().mockRejectedValue(new Error('socket hang up'))
    const out = await callTool(setup(send), 'send_notification', { userId: 'u1', type: 'x', data: {} })
    expect(out.isError).toBe(true)
    expect(out.text).toMatch(/idempotency key deduplicates/i)
  })

  test('a 500 on a send with an explicit key carries the at-most-once / 24-hour caveat through the protocol', async () => {
    const send = jest
      .fn()
      .mockRejectedValue(new NotifyreApiError(500, 'INTERNAL_ERROR', 'An unexpected error occurred'))
    const out = await callTool(setup(send), 'send_notification', {
      userId: 'u1', type: 'x', data: {}, idempotencyKey: 'order-42',
    })
    expect(send).toHaveBeenCalledTimes(1)
    expect(out.isError).toBe(true)
    expect(out.text).toMatch(/more than 24 hours ago/)
    expect(out.text).toMatch(/retry at most once/i)
    expect(out.text).not.toMatch(/retry later/i)
  })

  test('a 500 on a send with a derived key has no 24-hour caveat', async () => {
    const send = jest
      .fn()
      .mockRejectedValue(new NotifyreApiError(500, 'INTERNAL_ERROR', 'An unexpected error occurred'))
    const out = await callTool(setup(send), 'send_notification', { userId: 'u1', type: 'x', data: {} })
    expect(send).toHaveBeenCalledTimes(1)
    expect(out.text).toMatch(/outcome of this attempt is uncertain/i)
    expect(out.text).not.toMatch(/24 hours/)
  })

  test('an API error returns isError', async () => {
    const send = jest.fn().mockRejectedValue(new NotifyreApiError(422, 'UNPROCESSABLE', 'no channels'))
    const out = await callTool(setup(send), 'send_notification', { userId: 'u1', type: 'x', data: {} })
    expect(out.isError).toBe(true)
  })
})
