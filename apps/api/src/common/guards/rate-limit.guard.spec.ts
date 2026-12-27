import type { ExecutionContext } from '@nestjs/common';
import type { Project } from '@notifyre/database';
import { RateLimitGuard } from './rate-limit.guard';
import { RateLimitError } from '../errors';
import {
  fakeSlidingWindowRedis,
  type FakeSlidingWindowRedis,
} from '../../test-support/fake-sliding-window-redis';

function makeContext(project?: Project): ExecutionContext {
  const request = { project };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('RateLimitGuard', () => {
  let redis: FakeSlidingWindowRedis;
  let guard: RateLimitGuard;
  const project = { id: 'proj_1' } as Project;

  beforeEach(() => {
    redis = fakeSlidingWindowRedis();
    guard = new RateLimitGuard(redis as never);
  });

  it('passes through when no project is attached (ApiKeyGuard runs first and would already reject)', async () => {
    await expect(guard.canActivate(makeContext(undefined))).resolves.toBe(true);
    expect(redis.eval).not.toHaveBeenCalled();
  });

  afterEach(() => jest.useRealTimers());

  it('admits each request into a per-project sliding window of 100 per minute', async () => {
    await expect(guard.canActivate(makeContext(project))).resolves.toBe(true);

    const [, , key, , windowMs, limit] = redis.eval.mock.calls[0] as unknown[];
    expect(key).toBe('ratelimit:global:proj_1');
    expect(windowMs).toBe(60_000);
    expect(limit).toBe(100);
  });

  // security-audit.md #11: a fixed window let 100 in just before a minute boundary and another
  // 100 just after it. The sliding window holds any 60 seconds to 100.
  it('refuses a second full burst that straddles the old window boundary', async () => {
    jest.useFakeTimers({ now: 59_900 });
    for (let i = 0; i < 100; i++) await guard.canActivate(makeContext(project));

    jest.setSystemTime(60_100); // a new fixed window would have started here
    await expect(guard.canActivate(makeContext(project))).rejects.toThrow(
      RateLimitError,
    );

    jest.setSystemTime(59_900 + 60_000 + 1); // the burst has slid out of the window
    await expect(guard.canActivate(makeContext(project))).resolves.toBe(true);
  });

  it('allows the 100th request and rejects the 101st', async () => {
    for (let i = 0; i < 100; i++) {
      await expect(guard.canActivate(makeContext(project))).resolves.toBe(true);
    }
    await expect(guard.canActivate(makeContext(project))).rejects.toThrow(
      RateLimitError,
    );
  });

  it('lets exactly 100 of 150 simultaneous requests through', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 150 }, () =>
        guard.canActivate(makeContext(project)),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(100);
  });

  it('counts projects separately', async () => {
    for (let i = 0; i < 100; i++) await guard.canActivate(makeContext(project));
    await expect(
      guard.canActivate(makeContext({ id: 'proj_2' } as Project)),
    ).resolves.toBe(true);
  });
});
