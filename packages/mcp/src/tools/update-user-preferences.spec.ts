import { McpServer } from '@modelcontextprotocol/server'
import { NotifyreApiError } from '@notifyre/sdk'
import type { Notifyre } from '@notifyre/sdk'
import { registerUpdateUserPreferences } from './update-user-preferences'
import { callTool } from '../test-support/call-tool'
import { listRegisteredTools } from '../test-support/list-tools'

function setup(set: jest.Mock): McpServer {
  const server = new McpServer({ name: 't', version: '0.0.0' })
  registerUpdateUserPreferences(server, { preferences: { set } } as unknown as Notifyre)
  return server
}

const rule = { notificationType: '*', channel: 'sms', enabled: false }

describe('update_user_preferences', () => {
  test('sends only the named preference rows', async () => {
    const set = jest.fn().mockResolvedValue({ userId: 'u1', updated: 1 })
    await callTool(setup(set), 'update_user_preferences', { userId: 'u1', preferences: [rule] })
    expect(set).toHaveBeenCalledWith('u1', [rule])
  })

  test('passes frequency through', async () => {
    const set = jest.fn().mockResolvedValue({ userId: 'u1', updated: 1 })
    const r = { notificationType: 'digest.x', channel: 'email', enabled: true, frequency: 'DIGEST' }
    await callTool(setup(set), 'update_user_preferences', { userId: 'u1', preferences: [r] })
    expect(set).toHaveBeenCalledWith('u1', [r])
  })

  test('reports the count, structured result, and that other rows are untouched', async () => {
    const set = jest.fn().mockResolvedValue({ userId: 'u1', updated: 1 })
    const out = await callTool(setup(set), 'update_user_preferences', { userId: 'u1', preferences: [rule] })
    expect(out.isError).toBe(false)
    expect(out.text).toContain('u1')
    expect(out.text).toMatch(/1 rule/)
    expect(out.text).toMatch(/untouched/i)
    expect(out.text).toMatch(/get_user_preferences/)
    expect(out.structuredContent).toEqual({ userId: 'u1', updated: 1 })
  })

  test('mentions the push/sms no-effect caveat only when such a rule was written', async () => {
    const set = jest.fn().mockResolvedValue({ userId: 'u1', updated: 1 })
    const sms = await callTool(setup(set), 'update_user_preferences', { userId: 'u1', preferences: [rule] })
    expect(sms.text).toMatch(/no effect/i)
    const email = await callTool(setup(set), 'update_user_preferences', {
      userId: 'u1', preferences: [{ notificationType: 'a', channel: 'email', enabled: true }],
    })
    expect(email.text).not.toMatch(/no effect/i)
  })

  test('warns about 5 minute staleness when a "*" rule was written', async () => {
    const set = jest.fn().mockResolvedValue({ userId: 'u1', updated: 1 })
    const star = await callTool(setup(set), 'update_user_preferences', {
      userId: 'u1', preferences: [{ notificationType: '*', channel: 'email', enabled: false }],
    })
    expect(star.text).toMatch(/5 minutes/)
  })

  test('rejects an empty rule list without calling the SDK', async () => {
    const set = jest.fn()
    const out = await callTool(setup(set), 'update_user_preferences', { userId: 'u1', preferences: [] })
    expect(out.isError).toBe(true)
    expect(set).not.toHaveBeenCalled()
  })

  test('rejects an invalid channel', async () => {
    const set = jest.fn()
    const out = await callTool(setup(set), 'update_user_preferences', {
      userId: 'u1', preferences: [{ notificationType: '*', channel: 'fax', enabled: true }],
    })
    expect(out.isError).toBe(true)
    expect(set).not.toHaveBeenCalled()
  })

  test('description limits use to explicit requests and forbids bypassing opt-outs', async () => {
    const tools = await listRegisteredTools(setup(jest.fn()))
    const d = tools.find((t) => t.name === 'update_user_preferences')?.description ?? ''
    expect(d).toMatch(/real end user/i)
    expect(d).toMatch(/explicitly asked/i)
    expect(d).toMatch(/never to get a (particular )?notification through/i)
    expect(d).toMatch(/untouched/i)
  })

  test('annotations: destructive (an upsert overwrites a recorded choice) and idempotent', async () => {
    const tools = await listRegisteredTools(setup(jest.fn()))
    const a = tools.find((t) => t.name === 'update_user_preferences')?.annotations
    expect(a).toMatchObject({ readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true })
  })

  test('rejects an unlisted field inside a rule', async () => {
    const set = jest.fn()
    const out = await callTool(setup(set), 'update_user_preferences', {
      userId: 'u1', preferences: [{ ...rule, priority: 'high' }],
    })
    expect(out.isError).toBe(true)
    expect(out.text).toContain('priority')
    expect(set).not.toHaveBeenCalled()
  })

  test('an SDK rejection returns isError', async () => {
    const set = jest.fn().mockRejectedValue(new NotifyreApiError(400, 'VALIDATION_ERROR', 'bad'))
    const out = await callTool(setup(set), 'update_user_preferences', { userId: 'u1', preferences: [rule] })
    expect(out.isError).toBe(true)
  })
})
