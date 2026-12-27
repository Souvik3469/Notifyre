import type { ExecutionContext } from '@nestjs/common';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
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

describe('AuthRateLimitGuard', () => {
  let redis: FakeSlidingWindowRedis;
  let guard: AuthRateLimitGuard;

  beforeEach(() => {
    redis = fakeSlidingWindowRedis();
    guard = new AuthRateLimitGuard(redis as never);
  });

  afterEach(() => jest.useRealTimers());

  it('records the attempt up front on authfail:{ip}: 10 per sliding 15 minutes, refused attempts counted', async () => {
    await expect(guard.canActivate(makeContext('1.2.3.4'))).resolves.toBe(true);
    expect(redis.eval).toHaveBeenCalledWith(
      expect.any(String),
      1,
      'authfail:1.2.3.4',
      expect.any(Number),
      15 * 60 * 1000,
      10,
      expect.any(String),
      '1',
    );
  });

  it('keeps an IP that keeps guessing locked out, and lets it back in once fewer than 10 attempts are in the last 15 minutes', async () => {
    const window = 15 * 60 * 1000;
    jest.useFakeTimers({ now: 0 });
    for (let i = 0; i < 10; i++)
      await guard.canActivate(makeContext('1.2.3.4'));

    // One refused guess a minute for 20 minutes: each is recorded, so the lockout holds past
    // the point where the first 10 attempts have aged out.
    for (let minute = 1; minute <= 20; minute++) {
      jest.setSystemTime(minute * 60_000);
      await expect(guard.canActivate(makeContext('1.2.3.4'))).rejects.toThrow(
        RateLimitError,
      );
    }

    // The 10 attempts kept are minutes 11-20; minute 11's ages out just after 11 + 15 = 26
    // minutes. (No probe before that: a refused probe is itself recorded.)
    expect(redis.sets.get('authfail:1.2.3.4')?.[0]).toBe(11 * 60_000);
    jest.setSystemTime(11 * 60_000 + window + 1);
    await expect(guard.canActivate(makeContext('1.2.3.4'))).resolves.toBe(true);
  });

  it('keeps its stored attempts bounded at 10 however long the guessing lasts', async () => {
    for (let i = 0; i < 200; i++) {
      await guard.canActivate(makeContext('1.2.3.4')).catch(() => undefined);
    }
    expect(redis.sets.get('authfail:1.2.3.4')).toHaveLength(10);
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
    await redis.del('authfail:1.2.3.4'); // what AuthService.login does on success
    await expect(guard.canActivate(makeContext('1.2.3.4'))).resolves.toBe(true);
  });
});
