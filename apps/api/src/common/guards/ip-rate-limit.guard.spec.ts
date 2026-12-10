import type { ExecutionContext } from '@nestjs/common';
import { IpRateLimitGuard } from './ip-rate-limit.guard';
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
    eval: jest.fn((_script: string, _n: number, key: string) => {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return Promise.resolve(next);
    }),
  };
}

describe('IpRateLimitGuard', () => {
  let redis: ReturnType<typeof fakeCounterRedis>;
  let guard: IpRateLimitGuard;

  beforeEach(() => {
    redis = fakeCounterRedis();
    guard = new IpRateLimitGuard(redis as never);
  });

  it('uses a per-IP key with a 15-minute TTL', async () => {
    await guard.canActivate(makeContext('1.2.3.4'));
    const [, , key, ttl] = redis.eval.mock.calls[0] as unknown[];
    expect(key).toMatch(/^ratelimit:ip:1\.2\.3\.4:\d+$/);
    expect(ttl).toBe(15 * 60 * 1000);
  });

  it('allows 10 requests and rejects the 11th', async () => {
    for (let i = 0; i < 10; i++) {
      await expect(guard.canActivate(makeContext('1.2.3.4'))).resolves.toBe(
        true,
      );
    }
    await expect(guard.canActivate(makeContext('1.2.3.4'))).rejects.toThrow(
      RateLimitError,
    );
  });

  it('counts IPs separately', async () => {
    for (let i = 0; i < 10; i++)
      await guard.canActivate(makeContext('1.1.1.1'));
    await expect(guard.canActivate(makeContext('2.2.2.2'))).resolves.toBe(true);
  });
});
