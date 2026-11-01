import { createHash } from 'node:crypto'
import type { SendNotificationInput } from '@notifyre/sdk'

export type SendNotificationContent = Omit<SendNotificationInput, 'idempotencyKey'>

const IDEMPOTENCY_KEY_PREFIX = 'mcp-'

function canonicalise(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalise)
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {}
    for (const key of Object.keys(value).sort()) {
      const entry = (value as Record<string, unknown>)[key]
      if (entry !== undefined) {
        sorted[key] = canonicalise(entry)
      }
    }
    return sorted
  }
  return value
}

/**
 * Derives a deterministic idempotency key from a send's semantic content, so an
 * LLM retry of an identical request dedups instead of notifying a human twice.
 * `channels` is sorted because routing treats it as a set; all other arrays keep
 * their order. Absent and explicitly-undefined optional fields hash identically.
 *
 * The UTC calendar date of `now` is part of the hash. The API's dedup cache lasts only 24h, but the
 * database has a permanent unique constraint on (projectId, idempotencyKey) that nothing catches, so
 * a key reused after 24h is an unhandled 500 forever. A pure content hash would hit that for any
 * identical repeat send (e.g. a daily reminder); bucketing by day keeps same-day retries deduplicated
 * and lets the same content go out as new on a later day.
 */
export function deriveIdempotencyKey(input: SendNotificationContent, now: Date = new Date()): string {
  const semantic = {
    userId: input.userId,
    type: input.type,
    templateId: input.templateId,
    channels: input.channels === undefined ? undefined : [...input.channels].sort(),
    data: input.data,
    scheduledAt: input.scheduledAt,
    utcDay: now.toISOString().slice(0, 10),
  }
  const digest = createHash('sha256').update(JSON.stringify(canonicalise(semantic))).digest('hex')
  return `${IDEMPOTENCY_KEY_PREFIX}${digest}`
}
