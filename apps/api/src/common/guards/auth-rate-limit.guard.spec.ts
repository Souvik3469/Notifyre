import type { ExecutionContext } from '@nestjs/common';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { RateLimitError } from '../errors';

function makeContext(ip: string): ExecutionContext {
  const request = { ip };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('AuthRateLimitGuard', () => {
  const mockCache = { get: jest.fn() };
  let guard: AuthRateLimitGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    guard = new AuthRateLimitGuard(mockCache as never);
  });

  it('allows the request when under the failure threshold', async () => {
    mockCache.get.mockResolvedValue(9);
    await expect(guard.canActivate(makeContext('1.2.3.4'))).resolves.toBe(true);
  });

  it('allows the request when no failures have been recorded yet', async () => {
    mockCache.get.mockResolvedValue(undefined);
    await expect(guard.canActivate(makeContext('1.2.3.4'))).resolves.toBe(true);
  });

  it('blocks once the failure threshold is reached', async () => {
    mockCache.get.mockResolvedValue(10);
    await expect(guard.canActivate(makeContext('1.2.3.4'))).rejects.toThrow(
      RateLimitError,
    );
  });
});
