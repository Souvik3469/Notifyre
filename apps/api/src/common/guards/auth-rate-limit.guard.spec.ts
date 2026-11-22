import type { ExecutionContext } from '@nestjs/common';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { RateLimitError } from '../errors';

function makeContext(ip: string): ExecutionContext {
  const request = { ip };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function fakeCounterRedis() {
  const counts = new Map<string, number>();
  return {
    counts,
    eval: jest.fn((_script: string, _n: number, key: string) => {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return Promise.resolve(next);
    }),
  };
}

describe('AuthRateLimitGuard', () => {
  let redis: ReturnType<typeof fakeCounterRedis>;
  let guard: AuthRateLimitGuard;

  beforeEach(() => {
    redis = fakeCounterRedis();
    guard = new AuthRateLimitGuard(redis as never);
  });

  it('counts the attempt up front on authfail:{ip} with a 15-minute TTL', async () => {
    await expect(guard.canActivate(makeContext('1.2.3.4'))).resolves.toBe(true);
    expect(redis.eval).toHaveBeenCalledWith(
      expect.any(String),
      1,
      'authfail:1.2.3.4',
      15 * 60 * 1000,
    );
  });

  it('allows 10 attempts and blocks the 11th', async () => {
    for (let i = 0; i < 10; i++) {
      await expect(guard.canActivate(makeContext('1.2.3.4'))).resolves.toBe(
        true,
      );
    }
    await expect(guard.canActivate(makeContext('1.2.3.4'))).rejects.toThrow(
      RateLimitError,
    );
  });

  it('lets only 10 of a burst of 50 parallel attempts through', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 50 }, () =>
        guard.canActivate(makeContext('1.2.3.4')),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(10);
  });

  it('starts over once a success has cleared the key', async () => {
    for (let i = 0; i < 10; i++)
      await guard.canActivate(makeContext('1.2.3.4'));
    redis.counts.delete('authfail:1.2.3.4'); // what AuthService.login does on success
    await expect(guard.canActivate(makeContext('1.2.3.4'))).resolves.toBe(true);
  });
});
