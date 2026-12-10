import { EmailRateLimitGuard } from './email-rate-limit.guard';
import { RateLimitError } from '../errors';
import {
  fakeSlidingWindowRedis,
  type FakeSlidingWindowRedis,
} from '../../test-support/fake-sliding-window-redis';

function makeContext(body: unknown) {
  return {
    switchToHttp: () => ({ getRequest: () => ({ body }) }),
  } as never;
}

describe('EmailRateLimitGuard', () => {
  let redis: FakeSlidingWindowRedis;
  let guard: EmailRateLimitGuard;

  beforeEach(() => {
    redis = fakeSlidingWindowRedis();
    guard = new EmailRateLimitGuard(redis as never);
  });

  afterEach(() => jest.useRealTimers());

  it('uses a per-address sliding window of 10 per 15 minutes', async () => {
    await guard.canActivate(makeContext({ email: 'A@b.com' }));
    const [, , key, , windowMs, limit, , flag] = redis.eval.mock
      .calls[0] as unknown[];
    expect(key).toBe('ratelimit:email:a@b.com');
    expect(windowMs).toBe(15 * 60 * 1000);
    expect(limit).toBe(10);
    expect(flag).toBe('0');
  });

  it('holds any 15 minutes to 10 attempts, even across the old window boundary', async () => {
    const window = 15 * 60 * 1000;
    jest.useFakeTimers({ now: window - 100 });
    for (let i = 0; i < 10; i++) {
      await guard.canActivate(makeContext({ email: 'a@b.com' }));
    }

    jest.setSystemTime(window + 100);
    await expect(
      guard.canActivate(makeContext({ email: 'a@b.com' })),
    ).rejects.toThrow(RateLimitError);

    jest.setSystemTime(2 * window - 99);
    await expect(
      guard.canActivate(makeContext({ email: 'a@b.com' })),
    ).resolves.toBe(true);
  });

  it('allows the first attempt for an address', async () => {
    await expect(
      guard.canActivate(makeContext({ email: 'a@b.com' })),
    ).resolves.toBe(true);
  });

  it('blocks once the per-address ceiling is reached', async () => {
    for (let i = 0; i < 10; i++) {
      await guard.canActivate(makeContext({ email: 'a@b.com' }));
    }

    await expect(
      guard.canActivate(makeContext({ email: 'a@b.com' })),
    ).rejects.toThrow(RateLimitError);
  });

  it('buckets case-insensitively, so casing cannot reset the counter', async () => {
    for (let i = 0; i < 10; i++) {
      await guard.canActivate(makeContext({ email: 'a@b.com' }));
    }

    await expect(
      guard.canActivate(makeContext({ email: 'A@B.CoM' })),
    ).rejects.toThrow(RateLimitError);
  });

  it('ignores surrounding whitespace for the same reason', async () => {
    for (let i = 0; i < 10; i++) {
      await guard.canActivate(makeContext({ email: 'a@b.com' }));
    }

    await expect(
      guard.canActivate(makeContext({ email: '  a@b.com  ' })),
    ).rejects.toThrow(RateLimitError);
  });

  it('counts each address separately', async () => {
    for (let i = 0; i < 10; i++) {
      await guard.canActivate(makeContext({ email: 'a@b.com' }));
    }

    await expect(
      guard.canActivate(makeContext({ email: 'other@b.com' })),
    ).resolves.toBe(true);
  });

  it('lets only 10 of 30 simultaneous attempts on one address through', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 30 }, () =>
        guard.canActivate(makeContext({ email: 'a@b.com' })),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(10);
  });

  it('passes through when there is no usable email, leaving it to DTO validation', async () => {
    await expect(guard.canActivate(makeContext({}))).resolves.toBe(true);
    await expect(guard.canActivate(makeContext({ email: 42 }))).resolves.toBe(
      true,
    );
    await expect(guard.canActivate(makeContext(undefined))).resolves.toBe(true);
  });
});
