// stdout carries the JSON-RPC stream, so all diagnostics go to stderr.
export function logError(message: string): void {
  process.stderr.write(`[notifyre-mcp] ERROR ${message}\n`)
}

export function logInfo(message: string): void {
  process.stderr.write(`[notifyre-mcp] INFO ${message}\n`)
}
