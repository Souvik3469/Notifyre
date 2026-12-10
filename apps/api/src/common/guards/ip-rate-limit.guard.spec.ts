import type { ExecutionContext } from '@nestjs/common';
import { IpRateLimitGuard } from './ip-rate-limit.guard';
import { RateLimitError } from '../errors';
import {
  fakeSlidingWindowRedis,
  type FakeSlidingWindowRedis,
} from '../../test-support/fake-sliding-window-redis';

function makeContext(ip: string): ExecutionContext {
  const request = { ip };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('IpRateLimitGuard', () => {
  let redis: FakeSlidingWindowRedis;
  let guard: IpRateLimitGuard;

  beforeEach(() => {
    redis = fakeSlidingWindowRedis();
    guard = new IpRateLimitGuard(redis as never);
  });

  afterEach(() => jest.useRealTimers());

  it('uses a per-IP sliding window of 10 per 15 minutes', async () => {
    await guard.canActivate(makeContext('1.2.3.4'));
    const [, , key, , windowMs, limit] = redis.eval.mock.calls[0] as unknown[];
    expect(key).toBe('ratelimit:ip:1.2.3.4');
    expect(windowMs).toBe(15 * 60 * 1000);
    expect(limit).toBe(10);
  });

  it('holds any 15 minutes to 10, even across the old window boundary', async () => {
    const window = 15 * 60 * 1000;
    jest.useFakeTimers({ now: window - 100 });
    for (let i = 0; i < 10; i++)
      await guard.canActivate(makeContext('1.2.3.4'));

    jest.setSystemTime(window + 100);
    await expect(guard.canActivate(makeContext('1.2.3.4'))).rejects.toThrow(
      RateLimitError,
    );

    jest.setSystemTime(2 * window - 99);
    await expect(guard.canActivate(makeContext('1.2.3.4'))).resolves.toBe(true);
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
