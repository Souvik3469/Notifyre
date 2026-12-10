import { EmailRateLimitGuard } from './email-rate-limit.guard';
import { RateLimitError } from '../errors';

function makeContext(body: unknown) {
  return {
    switchToHttp: () => ({ getRequest: () => ({ body }) }),
  } as never;
}

describe('EmailRateLimitGuard', () => {
  let store: Map<string, number>;
  let redis: { eval: jest.Mock };
  let guard: EmailRateLimitGuard;

  beforeEach(() => {
    store = new Map();
    // Stands in for the atomic INCR script: each call gets the next number for its key.
    redis = {
      eval: jest.fn((_script: string, _n: number, key: string) => {
        const next = (store.get(key) ?? 0) + 1;
        store.set(key, next);
        return Promise.resolve(next);
      }),
    };
    guard = new EmailRateLimitGuard(redis as never);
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
