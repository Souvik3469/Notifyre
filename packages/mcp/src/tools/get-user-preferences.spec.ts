import { McpServer } from '@modelcontextprotocol/server'
import { NotifyreApiError } from '@notifyre/sdk'
import type { Notifyre, GetPreferencesResult } from '@notifyre/sdk'
import { registerGetUserPreferences } from './get-user-preferences'
import { callTool } from '../test-support/call-tool'

function setup(get: jest.Mock): McpServer {
  const server = new McpServer({ name: 't', version: '0.0.0' })
  registerGetUserPreferences(server, { preferences: { get } } as unknown as Notifyre)
  return server
}

describe('get_user_preferences', () => {
  test('a user with no preference rows is reported as all-channels-enabled, not opted out', async () => {
    const res: GetPreferencesResult = { userId: 'u1', preferences: [] }
    const get = jest.fn().mockResolvedValue(res)
    const out = await callTool(setup(get), 'get_user_preferences', { userId: 'u1' })
    expect(get).toHaveBeenCalledWith('u1')
    expect(out.text).toMatch(/default/i)
    expect(out.text).toMatch(/enabled/i)
    expect(out.text).toMatch(/project's default channels/i)
    expect(out.text).toMatch(/only email and inapp have delivery providers/i)
    expect(out.text).not.toMatch(/all channels/i)
    expect(out.text).not.toMatch(/opted out|disabled/i)
    expect(out.structuredContent).toEqual(res)
  })

  test('non-empty result lists rules and explains precedence and push/sms', async () => {
    const res: GetPreferencesResult = {
      userId: 'u1',
      preferences: [
        { notificationType: '*', channel: 'email', enabled: false, frequency: 'DIGEST' },
        { notificationType: 'order.shipped', channel: 'inapp', enabled: true },
      ],
    }
    const out = await callTool(setup(jest.fn().mockResolvedValue(res)), 'get_user_preferences', { userId: 'u1' })
    expect(out.isError).toBe(false)
    expect(out.text).toContain('order.shipped')
    expect(out.text).toMatch(/overrides/i)
    expect(out.text).toMatch(/push/)
    expect(out.text).toMatch(/no effect/i)
    expect(out.structuredContent).toEqual(res)
  })

  test('an SDK rejection returns isError', async () => {
    const get = jest.fn().mockRejectedValue(new NotifyreApiError(500, 'INTERNAL', 'boom'))
    const out = await callTool(setup(get), 'get_user_preferences', { userId: 'u1' })
    expect(out.isError).toBe(true)
  })
})
