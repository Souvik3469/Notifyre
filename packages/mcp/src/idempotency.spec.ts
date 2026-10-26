import { deriveIdempotencyKey, SendNotificationContent } from './idempotency'

describe('deriveIdempotencyKey', () => {
  test('is stable across object key ordering', () => {
    const a = { userId: 'u1', type: 't', data: { a: 1, b: 2 } }
    const b = { userId: 'u1', type: 't', data: { b: 2, a: 1 } }
    expect(deriveIdempotencyKey(a)).toBe(deriveIdempotencyKey(b))
  })

  test('differs when semantic content differs', () => {
    expect(deriveIdempotencyKey({ userId: 'u1', type: 't', data: {} })).not.toBe(
      deriveIdempotencyKey({ userId: 'u2', type: 't', data: {} }),
    )
  })

  test('canonicalises nested objects and arrays stably', () => {
    const a = { userId: 'u', type: 't', data: { o: { y: 1, x: [1, { q: 1, p: 2 }] } } }
    const b = { userId: 'u', type: 't', data: { o: { x: [1, { p: 2, q: 1 }], y: 1 } } }
    expect(deriveIdempotencyKey(a)).toBe(deriveIdempotencyKey(b))
  })

  test('preserves array order as significant', () => {
    expect(deriveIdempotencyKey({ userId: 'u', type: 't', data: { a: [1, 2] } })).not.toBe(
      deriveIdempotencyKey({ userId: 'u', type: 't', data: { a: [2, 1] } }),
    )
  })

  test('channels order is not significant', () => {
    const a: SendNotificationContent = { userId: 'u', type: 't', data: {}, channels: ['email', 'inapp'] }
    const b: SendNotificationContent = { userId: 'u', type: 't', data: {}, channels: ['inapp', 'email'] }
    expect(deriveIdempotencyKey(a)).toBe(deriveIdempotencyKey(b))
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
    expect(deriveIdempotencyKey(absent)).toBe(deriveIdempotencyKey(undef))
  })

  test('returns mcp- prefixed lowercase hex SHA-256 digest', () => {
    expect(deriveIdempotencyKey({ userId: 'u', type: 't', data: {} })).toMatch(/^mcp-[0-9a-f]{64}$/)
  })
})
