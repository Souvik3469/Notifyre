import type { McpServer } from '@modelcontextprotocol/server'
import type { Notifyre } from '@notifyre/sdk'
import { registerGetNotification } from './get-notification'
import { registerListNotifications } from './list-notifications'
import { registerListTemplates } from './list-templates'
import { registerGetTemplate } from './get-template'
import { registerGetUserPreferences } from './get-user-preferences'
import { registerGetAnalyticsOverview } from './get-analytics-overview'
import { registerSendNotification } from './send-notification'
import { registerUpdateUserPreferences } from './update-user-preferences'

export type ToolRegistration = (server: McpServer, client: Notifyre) => void

const registrations: ToolRegistration[] = [
  registerGetNotification,
  registerListNotifications,
  registerListTemplates,
  registerGetTemplate,
  registerGetUserPreferences,
  registerGetAnalyticsOverview,
  registerSendNotification,
  registerUpdateUserPreferences,
]

export function registerAllTools(server: McpServer, client: Notifyre): void {
  for (const register of registrations) register(server, client)
}
