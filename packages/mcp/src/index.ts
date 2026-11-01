#!/usr/bin/env node
// stdout is the JSON-RPC channel for the stdio transport. All diagnostics go to
// stderr via logger.ts. Never use console.log in this package.
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import { loadConfig } from './config'
import { logError, logInfo } from './logger'
import { createServer } from './server'

async function main(): Promise<void> {
  const config = loadConfig(process.env)
  const server = createServer(config)
  await server.connect(new StdioServerTransport())
  logInfo(`notifyre MCP server running on stdio (api: ${config.baseUrl})`)
}

main().catch((error: unknown) => {
  logError(error instanceof Error ? error.message : 'Unknown startup error')
  process.exitCode = 1
})
