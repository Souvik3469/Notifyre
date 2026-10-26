import { McpServer } from '@modelcontextprotocol/server'
import { NotifyreApiError } from '@notifyre/sdk'
import type { Notifyre, ListNotificationsResult } from '@notifyre/sdk'
import { registerListNotifications, inputSchema } from './list-notifications'
import { callTool } from '../test-support/call-tool'

function setup(list: jest.Mock): McpServer {
  const server = new McpServer({ name: 't', version: '0.0.0' })
  registerListNotifications(server, { notifications: { list } } as unknown as Notifyre)
  return server
}

const page: ListNotificationsResult = {
  data: [
    {
      id: 'n1',
      userId: 'u1',
      type: 'order.shipped',
      status: 'delivered',
      channels: ['email'],
      createdAt: '2026-10-01T00:00:00.000Z',
      scheduledAt: null,
    },
  ],
  pagination: { cursor: 'abc123', hasMore: true },
}

describe('list_notifications', () => {
  test('returns structuredContent matching the SDK response and forwards filters', async () => {
    const list = jest.fn().mockResolvedValue(page)
    const out = await callTool(setup(list), 'list_notifications', {
      userId: 'u1',
      status: 'delivered',
      limit: 5,
    })
    // The API filters on upper-case stored values (notifications.service.ts findAll).
    expect(list).toHaveBeenCalledWith({ userId: 'u1', status: 'DELIVERED', limit: 5 })
    expect(out.isError).toBe(false)
    expect(out.structuredContent).toEqual(page)
  })

  test('states the cursor when more pages exist', async () => {
    const out = await callTool(setup(jest.fn().mockResolvedValue(page)), 'list_notifications', {})
    expect(out.text).toContain('abc123')
    expect(out.text).toMatch(/cursor/)
  })

  test('does not mention a cursor on the last page', async () => {
    const last = { ...page, pagination: { cursor: null, hasMore: false } }
    const out = await callTool(setup(jest.fn().mockResolvedValue(last)), 'list_notifications', {})
    expect(out.text).not.toMatch(/next page/i)
  })

  test('an empty list says so in words', async () => {
    const empty = { data: [], pagination: { cursor: null, hasMore: false } }
    const out = await callTool(setup(jest.fn().mockResolvedValue(empty)), 'list_notifications', {})
    expect(out.text).toMatch(/no notifications/i)
    expect(out.isError).toBe(false)
  })

  test('an SDK rejection returns isError', async () => {
    const list = jest.fn().mockRejectedValue(new NotifyreApiError(500, 'INTERNAL', 'boom'))
    const out = await callTool(setup(list), 'list_notifications', {})
    expect(out.isError).toBe(true)
  })

  test('rejects a limit above the API maximum, naming it', () => {
    const parsed = inputSchema.safeParse({ limit: 500 })
    expect(parsed.success).toBe(false)
    expect(JSON.stringify(parsed.error)).toMatch(/100/)
  })

  test('accepts partially_delivered and sends it upper-cased', async () => {
    expect(inputSchema.safeParse({ status: 'partially_delivered' }).success).toBe(true)
    const list = jest.fn().mockResolvedValue(page)
    await callTool(setup(list), 'list_notifications', { status: 'partially_delivered' })
    expect(list).toHaveBeenCalledWith({ status: 'PARTIALLY_DELIVERED' })
  })

  test('omits status entirely when not filtering', async () => {
    const list = jest.fn().mockResolvedValue(page)
    await callTool(setup(list), 'list_notifications', { userId: 'u1' })
    expect(list).toHaveBeenCalledWith({ userId: 'u1' })
  })

  test('rejects an unknown status', () => {
    expect(inputSchema.safeParse({ status: 'bogus' }).success).toBe(false)
  })
})
