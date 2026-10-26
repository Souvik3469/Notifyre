import { InMemoryTransport } from '@modelcontextprotocol/server'
import type { McpServer } from '@modelcontextprotocol/server'
import { Client } from '@modelcontextprotocol/client'

export interface ToolCallOutcome {
  text: string
  isError: boolean
  structuredContent: Record<string, unknown> | undefined
}

export async function callTool(
  server: McpServer,
  name: string,
  args: Record<string, unknown>,
): Promise<ToolCallOutcome> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'call-tool-test-client', version: '0.0.0' })
  await server.connect(serverTransport)
  await client.connect(clientTransport)
  try {
    const result = await client.callTool({ name, arguments: args })
    const first = (result.content as Array<{ type: string; text?: string }>)[0]
    return {
      text: first?.type === 'text' ? (first.text ?? '') : '',
      isError: result.isError === true,
      structuredContent: result.structuredContent as Record<string, unknown> | undefined,
    }
  } finally {
    await client.close()
    await server.close()
  }
}
