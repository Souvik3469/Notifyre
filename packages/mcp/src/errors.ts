import { NotifyreApiError } from '@notifyre/sdk'
import type { CallToolResult } from '@modelcontextprotocol/server'

export interface ToolErrorContext {
  tool: string
  isSend?: boolean
  /** True when the caller supplied idempotencyKey rather than letting it be derived. */
  explicitIdempotencyKey?: boolean
}

const API_KEY_PATTERN = /nfy_(live|test)_[A-Za-z0-9]+/g
const REDACTED = '[redacted]'

const SEND_CAVEAT =
  'This was a send, so the notification may or may not have been delivered. ' +
  'Retrying with exactly the same arguments, on the same UTC day, is safe, because the idempotency key ' +
  'deduplicates it. A retry with different arguments is a new notification and can send a second one.'

// A send that failed server-side may still have been accepted. The API answers a reused
// explicit key with a 500 forever once its 24h dedup cache entry has expired (the DB unique
// constraint is permanent and the P2002 is uncaught), and its 500 body is always generic, so
// the only signal available here is whether the caller chose the key themselves.
function describeUncertainSend(context: ToolErrorContext): string {
  const base =
    'The outcome of this attempt is uncertain: the notification may or may not have been accepted for delivery. ' +
    'An identical retry (exactly the same arguments) is safe, because the idempotency key deduplicates it.'
  if (!context.explicitIdempotencyKey) {
    return `${base} If an identical retry fails the same way, stop and tell the user the service is having problems.`
  }
  return (
    `${base} You supplied an explicit idempotencyKey: if this key was already used for a send more than ` +
    '24 hours ago, the API rejects it on every attempt. So retry at most once; if it fails again, stop and ' +
    'report the failure to the user. Choose a new key only if this is genuinely a different notification.'
  )
}

function redact(text: string): string {
  return text.replace(API_KEY_PATTERN, REDACTED)
}

function describeValidation(error: NotifyreApiError): string {
  const details = error.details ?? []
  const lines = details.length
    ? details.map((d) => `- ${redact(d.field)}: ${redact(d.message)}`).join('\n')
    : `- ${redact(error.message)}`
  return (
    'The request was rejected because some parameters are invalid:\n' +
    `${lines}\n` +
    'Fix these parameters and retry. Retrying unchanged will fail the same way.'
  )
}

// Keyed on the exact tool name: a 404 from send_notification is not about a notification id.
const NOT_FOUND_HINTS: Record<string, string> = {
  get_notification: ' Call list_notifications to find valid notification ids.',
  get_template: ' Call list_templates to find valid template ids.',
}

function describeNotFound(tool: string): string {
  const hint = NOT_FOUND_HINTS[tool] ?? ''
  return (
    'The requested resource was not found. It either does not exist or belongs to another project ' +
    '(a different project than the one this API key is scoped to).' +
    `${hint} Check the id and retry with a correct one; retrying the same id will fail again.`
  )
}

function describeUnprocessable(error: NotifyreApiError): string {
  const message = redact(error.message)
  if (/template/i.test(message)) {
    return (
      `The server could not process the request: ${message}. ` +
      'The templateId does not match a template in this project. ' +
      'Call list_templates to see valid template ids, fix templateId, and retry. This is recoverable.'
    )
  }
  return (
    `The server could not process the request: ${message}. ` +
    'This usually means the user has opted out of every channel, so no channels are enabled for them. ' +
    'This is terminal and not retryable: the opt-out is the end user\'s own choice. ' +
    'Do not call update_user_preferences to re-enable a channel to work around it. ' +
    'Report to the user that this recipient cannot be notified.'
  )
}

function describeApiError(error: NotifyreApiError, context: ToolErrorContext): string {
  switch (error.code) {
    case 'VALIDATION_ERROR':
      return describeValidation(error)
    case 'UNAUTHORIZED':
      return (
        'The Notifyre API rejected the API key. This is a server configuration problem, not something ' +
        'you can fix by changing parameters. Ask the user to check NOTIFYRE_API_KEY in the MCP server ' +
        'configuration. Do not retry.'
      )
    case 'FORBIDDEN':
      return (
        'The API key does not have access to this operation. This is not retryable; ' +
        'the user needs to use a key with the required access.'
      )
    case 'NOT_FOUND':
      return describeNotFound(context.tool)
    case 'UNPROCESSABLE':
      return describeUnprocessable(error)
    case 'CONFLICT':
      return (
        `The request conflicts with the current state: ${redact(error.message)}. ` +
        'Resolve the conflict described by the server before retrying; retrying unchanged will fail again.'
      )
    case 'RATE_LIMITED':
      return (
        'The project exceeded its rate limit of 100 requests per minute. The request was already ' +
        'attempted 3 times automatically and still hit the limit. Wait at least a minute before retrying, ' +
        'and avoid issuing further calls until then.'
      )
    case 'INTERNAL_ERROR':
      if (context.isSend) {
        return (
          'The Notifyre API failed with a server-side error. The request was attempted 3 times. ' +
          `This is not fixable by changing parameters. ${describeUncertainSend(context)}`
        )
      }
      return (
        'The Notifyre API failed with a server-side error. The request was attempted 3 times. ' +
        'This is not fixable by changing parameters; retry later, and if it persists tell the user ' +
        'the service is having problems.'
      )
    default: {
      if (error.status === 0 || error.status >= 500) {
        const base = 'The Notifyre API returned an error that could not be interpreted'
        return context.isSend
          ? `${base}. ${describeUncertainSend(context)}`
          : `${base}, so the outcome is unknown. Retrying may succeed.`
      }
      return (
        `The request was rejected and not processed (HTTP ${error.status}): ${redact(error.message)}. ` +
        'Do not retry it unchanged, it will fail the same way. Adjust the request based on the message above first.'
      )
    }
  }
}

function describeNetworkError(error: unknown, context: ToolErrorContext): string {
  const reason = error instanceof Error ? redact(error.message) : 'unknown failure'
  const base =
    `The Notifyre API is unreachable (${reason}). This is likely a network problem or timeout, ` +
    'not a problem with the parameters.'
  return context.isSend ? `${base} ${SEND_CAVEAT}` : `${base} Retrying later is safe.`
}

export function describeError(error: unknown, context: ToolErrorContext): string {
  if (error instanceof NotifyreApiError) {
    return describeApiError(error, context)
  }
  return describeNetworkError(error, context)
}

export function toolError(error: unknown, context: ToolErrorContext): CallToolResult {
  return {
    content: [{ type: 'text', text: describeError(error, context) }],
    isError: true,
  }
}
