import { InMemoryTransport } from '@modelcontextprotocol/server'
import type { McpServer, Tool } from '@modelcontextprotocol/server'
import { Client } from '@modelcontextprotocol/client'

export async function listRegisteredTools(server: McpServer): Promise<Tool[]> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'list-tools-test-client', version: '0.0.0' })
  await server.connect(serverTransport)
  await client.connect(clientTransport)
  try {
    const { tools } = await client.listTools()
    return tools
  } finally {
    await client.close()
    await server.close()
  }
}
