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

  test('differs when templateId differs', () => {
    expect(deriveIdempotencyKey({ userId: 'u', type: 't', data: {}, templateId: 'a' }, NOW)).not.toBe(
      deriveIdempotencyKey({ userId: 'u', type: 't', data: {}, templateId: 'b' }, NOW),
    )
    expect(deriveIdempotencyKey({ userId: 'u', type: 't', data: {}, templateId: 'a' }, NOW)).not.toBe(
      deriveIdempotencyKey({ userId: 'u', type: 't', data: {} }, NOW),
    )
  })

  test('differs when scheduledAt differs', () => {
    expect(
      deriveIdempotencyKey({ userId: 'u', type: 't', data: {}, scheduledAt: '2030-01-01T00:00:00Z' }, NOW),
    ).not.toBe(deriveIdempotencyKey({ userId: 'u', type: 't', data: {}, scheduledAt: '2030-01-02T00:00:00Z' }, NOW))
    expect(
      deriveIdempotencyKey({ userId: 'u', type: 't', data: {}, scheduledAt: '2030-01-01T00:00:00Z' }, NOW),
    ).not.toBe(deriveIdempotencyKey({ userId: 'u', type: 't', data: {} }, NOW))
  })

  // Pinned on purpose. Changing this digest means the derivation changed, which changes every derived
  // key: after a deploy, a same-day retry of a send made before the deploy would no longer match its
  // original key and would go out as a duplicate notification. Do not update it casually.
  test('pins the derivation for a fixed input and date', () => {
    expect(
      deriveIdempotencyKey(
        { userId: 'usr_123', type: 'order.shipped', templateId: 'tpl_1', data: { orderId: 42, email: 'a@example.com' } },
        NOW,
      ),
    ).toBe('mcp-37012357784f2851830a30f6d6805061cffe18f3d20067a4e807ff231b8fc338')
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
