import type { McpServer } from '@modelcontextprotocol/server'
import type { Notifyre } from '@notifyre/sdk'
import { registerGetNotification } from './get-notification'
import { registerListNotifications } from './list-notifications'

export type ToolRegistration = (server: McpServer, client: Notifyre) => void

const registrations: ToolRegistration[] = [
  registerGetNotification,
  registerListNotifications,
]

export function registerAllTools(server: McpServer, client: Notifyre): void {
  for (const register of registrations) register(server, client)
}
