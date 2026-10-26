import type { McpServer } from '@modelcontextprotocol/server'
import type { Notifyre } from '@notifyre/sdk'

export type ToolRegistration = (server: McpServer, client: Notifyre) => void

const registrations: ToolRegistration[] = []

export function registerAllTools(server: McpServer, client: Notifyre): void {
  for (const register of registrations) register(server, client)
}
