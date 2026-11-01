import { McpServer } from '@modelcontextprotocol/server'
import { NotifyreApiError } from '@notifyre/sdk'
import type { Notifyre, TemplateSummary } from '@notifyre/sdk'
import { registerListTemplates } from './list-templates'
import { callTool } from '../test-support/call-tool'

function setup(list: jest.Mock): McpServer {
  const server = new McpServer({ name: 't', version: '0.0.0' })
  registerListTemplates(server, { templates: { list } } as unknown as Notifyre)
  return server
}

const templates: TemplateSummary[] = [
  { id: 't1', name: 'Order shipped', type: 'order.shipped', createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-02T00:00:00.000Z' },
]

describe('list_templates', () => {
  test('wraps the SDK array in structuredContent.templates', async () => {
    const out = await callTool(setup(jest.fn().mockResolvedValue(templates)), 'list_templates', {})
    expect(out.isError).toBe(false)
    expect(out.structuredContent).toEqual({ templates })
    expect(out.text).toContain('t1')
    expect(out.text).toContain('get_template')
  })

  test('an empty list says so in words and is not an error', async () => {
    const out = await callTool(setup(jest.fn().mockResolvedValue([])), 'list_templates', {})
    expect(out.text).toMatch(/no templates/i)
    expect(out.isError).toBe(false)
    expect(out.structuredContent).toEqual({ templates: [] })
  })

  test('an SDK rejection returns isError', async () => {
    const list = jest.fn().mockRejectedValue(new NotifyreApiError(500, 'INTERNAL', 'boom'))
    const out = await callTool(setup(list), 'list_templates', {})
    expect(out.isError).toBe(true)
  })
})
