import { McpServer } from '@modelcontextprotocol/server'
import { NotifyreApiError } from '@notifyre/sdk'
import type { Notifyre, TemplateDetail } from '@notifyre/sdk'
import { registerGetTemplate, extractVariables } from './get-template'
import { callTool } from '../test-support/call-tool'

function setup(get: jest.Mock): McpServer {
  const server = new McpServer({ name: 't', version: '0.0.0' })
  registerGetTemplate(server, { templates: { get } } as unknown as Notifyre)
  return server
}

const base: TemplateDetail = {
  id: 't1', projectId: 'p1', name: 'Order shipped', type: 'order.shipped',
  emailSubject: 'Order {{orderId}} shipped', emailHtml: '<p>Hi {{name}}, order {{orderId}}</p>', emailText: null,
  inappTitle: null, inappBody: null, inappActionUrl: null,
  createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-02T00:00:00.000Z',
}

describe('extractVariables', () => {
  test('dedupes and keeps order of first appearance', () => {
    expect(extractVariables(['{{b}} {{a}} {{b}}', '{{c}} {{a}}'])).toEqual(['b', 'a', 'c'])
  })
  test('skips nulls', () => {
    expect(extractVariables([null, '{{x}}', null])).toEqual(['x'])
  })
  test('no placeholders gives an empty list', () => {
    expect(extractVariables(['plain', null])).toEqual([])
  })
  test('only matches the renderer syntax (word characters, no spaces)', () => {
    expect(extractVariables(['{{ spaced }} {{a-b}} {{ok_1}}'])).toEqual(['ok_1'])
  })
})

describe('get_template', () => {
  test('returns the template plus extracted variables across all fields', async () => {
    const out = await callTool(setup(jest.fn().mockResolvedValue(base)), 'get_template', { templateId: 't1' })
    expect(out.isError).toBe(false)
    expect(out.structuredContent).toEqual({ ...base, variables: ['orderId', 'name'] })
  })

  test('text lists variables, warns about silent empty rendering, and omits the HTML', async () => {
    const out = await callTool(setup(jest.fn().mockResolvedValue(base)), 'get_template', { templateId: 't1' })
    expect(out.text).toContain('orderId')
    expect(out.text).toContain('name')
    expect(out.text).toMatch(/send_notification/)
    expect(out.text).toMatch(/empty/i)
    expect(out.text).not.toContain('<p>')
  })

  test('a template with no variables says so', async () => {
    const t = { ...base, emailSubject: 'Hi', emailHtml: null }
    const out = await callTool(setup(jest.fn().mockResolvedValue(t)), 'get_template', { templateId: 't1' })
    expect(out.text).toMatch(/no variables/i)
    expect(out.structuredContent).toMatchObject({ variables: [] })
  })

  test('an SDK rejection returns isError', async () => {
    const get = jest.fn().mockRejectedValue(new NotifyreApiError(404, 'NOT_FOUND', 'nope'))
    const out = await callTool(setup(get), 'get_template', { templateId: 'x' })
    expect(out.isError).toBe(true)
  })
})
