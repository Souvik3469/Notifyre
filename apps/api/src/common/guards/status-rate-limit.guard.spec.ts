import type { ExecutionContext } from '@nestjs/common';
import { StatusRateLimitGuard } from './status-rate-limit.guard';
import { RateLimitError } from '../errors';

function contextFor(ip: string): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ ip }) }),
  } as unknown as ExecutionContext;
}

describe('StatusRateLimitGuard', () => {
  let store: Map<string, number>;
  let guard: StatusRateLimitGuard;

  beforeEach(() => {
    store = new Map();
    const cache = {
      get: jest.fn((k: string) => Promise.resolve(store.get(k))),
      set: jest.fn((k: string, v: number) => {
        store.set(k, v);
        return Promise.resolve();
      }),
    };
    guard = new StatusRateLimitGuard(cache as never);
  });

  it('allows 60 requests per IP per minute, then rejects the 61st', async () => {
    for (let i = 0; i < 60; i++) {
      await expect(guard.canActivate(contextFor('1.1.1.1'))).resolves.toBe(true);
    }
    await expect(guard.canActivate(contextFor('1.1.1.1'))).rejects.toThrow(
      RateLimitError,
    );
  });

  it('counts each IP separately', async () => {
    for (let i = 0; i < 60; i++) await guard.canActivate(contextFor('1.1.1.1'));
    await expect(guard.canActivate(contextFor('2.2.2.2'))).resolves.toBe(true);
  });
});
