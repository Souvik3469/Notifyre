import { McpServer } from '@modelcontextprotocol/server'
import { Notifyre } from '@notifyre/sdk'
import type { McpConfig } from './config'
import { registerAllTools } from './tools'
import pkg from '../package.json'

export function createServer(config: McpConfig): McpServer {
  const server = new McpServer({ name: 'notifyre', version: pkg.version })
  const client = new Notifyre(config.apiKey, { baseUrl: config.baseUrl })
  registerAllTools(server, client)
  return server
}
