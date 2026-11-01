import { createServer } from './server'
import { listRegisteredTools } from './test-support/list-tools'

const config = { apiKey: 'nfy_test_x', baseUrl: 'http://localhost:3001/v1' }

describe('createServer', () => {
  test('tools/list returns exactly the eight tools', async () => {
    const tools = await listRegisteredTools(createServer(config))
    expect(tools.map((t) => t.name).sort()).toEqual([
      'get_analytics_overview',
      'get_notification',
      'get_template',
      'get_user_preferences',
      'list_notifications',
      'list_templates',
      'send_notification',
      'update_user_preferences',
    ])
  })

  test('registers nothing that mutates credentials or project config', async () => {
    const tools = await listRegisteredTools(createServer(config))
    for (const tool of tools) {
      expect(tool.name).not.toMatch(
        /api_key|apikey|create_project|update_project|widget|token|delete_template|create_template|update_template|timeseries/i,
      )
    }
  })

  test('every tool input schema forbids unlisted fields', async () => {
    const tools = await listRegisteredTools(createServer(config))
    expect(tools).toHaveLength(8)
    for (const tool of tools) {
      expect({ name: tool.name, additionalProperties: tool.inputSchema.additionalProperties }).toEqual({
        name: tool.name,
        additionalProperties: false,
      })
    }
  })

  test('every tool declares an input and output schema', async () => {
    const tools = await listRegisteredTools(createServer(config))
    for (const tool of tools) {
      expect(tool.inputSchema).toBeDefined()
      expect(tool.outputSchema).toBeDefined()
    }
  })
})
