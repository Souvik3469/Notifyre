import { deriveIdempotencyKey, SendNotificationContent } from './idempotency'

describe('deriveIdempotencyKey', () => {
  const NOW = new Date('2026-10-26T12:00:00Z')
  test('is stable across object key ordering', () => {
    const a = { userId: 'u1', type: 't', data: { a: 1, b: 2 } }
    const b = { userId: 'u1', type: 't', data: { b: 2, a: 1 } }
    expect(deriveIdempotencyKey(a, NOW)).toBe(deriveIdempotencyKey(b, NOW))
  })

  test('differs when semantic content differs', () => {
    expect(deriveIdempotencyKey({ userId: 'u1', type: 't', data: {} }, NOW)).not.toBe(
      deriveIdempotencyKey({ userId: 'u2', type: 't', data: {} }, NOW),
    )
  })

  test('canonicalises nested objects and arrays stably', () => {
    const a = { userId: 'u', type: 't', data: { o: { y: 1, x: [1, { q: 1, p: 2 }] } } }
    const b = { userId: 'u', type: 't', data: { o: { x: [1, { p: 2, q: 1 }], y: 1 } } }
    expect(deriveIdempotencyKey(a, NOW)).toBe(deriveIdempotencyKey(b, NOW))
  })

  test('preserves array order as significant', () => {
    expect(deriveIdempotencyKey({ userId: 'u', type: 't', data: { a: [1, 2] } }, NOW)).not.toBe(
      deriveIdempotencyKey({ userId: 'u', type: 't', data: { a: [2, 1] } }, NOW),
    )
  })

  test('channels order is not significant', () => {
    const a: SendNotificationContent = { userId: 'u', type: 't', data: {}, channels: ['email', 'inapp'] }
    const b: SendNotificationContent = { userId: 'u', type: 't', data: {}, channels: ['inapp', 'email'] }
    expect(deriveIdempotencyKey(a, NOW)).toBe(deriveIdempotencyKey(b, NOW))
  })

  test('absent optional fields hash the same as explicitly undefined', () => {
    const absent: SendNotificationContent = { userId: 'u', type: 't', data: {} }
    const undef: SendNotificationContent = {
      userId: 'u',
      type: 't',
      data: {},
      templateId: undefined,
      channels: undefined,
      scheduledAt: undefined,
    }
    expect(deriveIdempotencyKey(absent, NOW)).toBe(deriveIdempotencyKey(undef, NOW))
  })

  test('returns mcp- prefixed lowercase hex SHA-256 digest', () => {
    expect(deriveIdempotencyKey({ userId: 'u', type: 't', data: {} }, NOW)).toMatch(/^mcp-[0-9a-f]{64}$/)
  })

  describe('UTC-day bucket', () => {
    const content: SendNotificationContent = { userId: 'u', type: 't', data: {} }

    test('same content on the same UTC day gives the same key', () => {
      expect(deriveIdempotencyKey(content, new Date('2026-10-26T00:00:00Z'))).toBe(
        deriveIdempotencyKey(content, new Date('2026-10-26T23:59:59Z')),
      )
    })

    test('same content one UTC day apart gives different keys', () => {
      expect(deriveIdempotencyKey(content, new Date('2026-10-26T12:00:00Z'))).not.toBe(
        deriveIdempotencyKey(content, new Date('2026-10-27T12:00:00Z')),
      )
    })

    test('the UTC midnight boundary changes the key', () => {
      expect(deriveIdempotencyKey(content, new Date('2026-10-26T23:59:59Z'))).not.toBe(
        deriveIdempotencyKey(content, new Date('2026-10-27T00:00:00Z')),
      )
    })
  })
})
