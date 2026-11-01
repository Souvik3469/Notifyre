import { EmailRateLimitGuard } from './email-rate-limit.guard';
import { RateLimitError } from '../errors';

function makeContext(body: unknown) {
  return {
    switchToHttp: () => ({ getRequest: () => ({ body }) }),
  } as never;
}

describe('EmailRateLimitGuard', () => {
  let store: Map<string, number>;
  let cache: { get: jest.Mock; set: jest.Mock };
  let guard: EmailRateLimitGuard;

  beforeEach(() => {
    store = new Map();
    cache = {
      get: jest.fn((k: string) => Promise.resolve(store.get(k))),
      set: jest.fn((k: string, v: number) => {
        store.set(k, v);
        return Promise.resolve();
      }),
    };
    guard = new EmailRateLimitGuard(cache as never);
  });

  it('allows the first attempt for an address', async () => {
    await expect(guard.canActivate(makeContext({ email: 'a@b.com' }))).resolves.toBe(true);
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

  it('passes through when there is no usable email, leaving it to DTO validation', async () => {
    await expect(guard.canActivate(makeContext({}))).resolves.toBe(true);
    await expect(guard.canActivate(makeContext({ email: 42 }))).resolves.toBe(true);
    await expect(guard.canActivate(makeContext(undefined))).resolves.toBe(true);
  });
});
