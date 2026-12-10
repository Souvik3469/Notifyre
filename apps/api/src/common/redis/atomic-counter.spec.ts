import { incrementWithTtl } from './atomic-counter';

describe('incrementWithTtl', () => {
  it('runs INCR and PEXPIRE as one script on the given key and TTL', async () => {
    const redis = { eval: jest.fn().mockResolvedValue(3) };

    await expect(
      incrementWithTtl(redis as never, 'ratelimit:x', 60_000),
    ).resolves.toBe(3);

    const [script, numKeys, key, ttl] = redis.eval.mock.calls[0] as [
      string,
      number,
      string,
      number,
    ];
    expect(script).toMatch(/INCR/);
    expect(script).toMatch(/PEXPIRE/);
    expect(numKeys).toBe(1);
    expect(key).toBe('ratelimit:x');
    expect(ttl).toBe(60_000);
  });

  it('converts the reply to a number', async () => {
    const redis = { eval: jest.fn().mockResolvedValue('7') };
    await expect(incrementWithTtl(redis as never, 'k', 1)).resolves.toBe(7);
  });
});
