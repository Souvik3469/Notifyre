import type { ExecutionContext } from '@nestjs/common';
import type { Project } from '@notifyre/database';
import { RateLimitGuard } from './rate-limit.guard';
import { RateLimitError } from '../errors';

function makeContext(project?: Project): ExecutionContext {
  const request = { project };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

// Stands in for the atomic INCR script: every call gets the next number for its key.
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

describe('RateLimitGuard', () => {
  let redis: ReturnType<typeof fakeCounterRedis>;
  let guard: RateLimitGuard;
  const project = { id: 'proj_1' } as Project;

  beforeEach(() => {
    redis = fakeCounterRedis();
    guard = new RateLimitGuard(redis as never);
  });

  it('passes through when no project is attached (ApiKeyGuard runs first and would already reject)', async () => {
    await expect(guard.canActivate(makeContext(undefined))).resolves.toBe(true);
    expect(redis.eval).not.toHaveBeenCalled();
  });

  it('counts each request against a per-project, per-minute key', async () => {
    await expect(guard.canActivate(makeContext(project))).resolves.toBe(true);

    const [, , key, ttl] = redis.eval.mock.calls[0] as unknown[];
    expect(key).toMatch(/^ratelimit:global:proj_1:\d+$/);
    expect(ttl).toBe(60_000);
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
