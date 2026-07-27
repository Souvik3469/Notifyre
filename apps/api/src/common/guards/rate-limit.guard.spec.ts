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

describe('RateLimitGuard', () => {
  const mockCache = { get: jest.fn(), set: jest.fn() };
  let guard: RateLimitGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    guard = new RateLimitGuard(mockCache as never);
  });

  it('passes through when no project is attached (ApiKeyGuard runs first and would already reject)', async () => {
    await expect(guard.canActivate(makeContext(undefined))).resolves.toBe(true);
    expect(mockCache.get).not.toHaveBeenCalled();
  });

  it('allows the request when under the limit and increments the counter', async () => {
    mockCache.get.mockResolvedValue(42);

    const result = await guard.canActivate(
      makeContext({ id: 'proj_1' } as Project),
    );

    expect(result).toBe(true);
    expect(mockCache.set).toHaveBeenCalledWith(
      expect.stringContaining('ratelimit:global:proj_1:'),
      43,
      60_000,
    );
  });

  it('throws RateLimitError once the window is at the cap', async () => {
    mockCache.get.mockResolvedValue(100);

    await expect(
      guard.canActivate(makeContext({ id: 'proj_1' } as Project)),
    ).rejects.toThrow(RateLimitError);
    expect(mockCache.set).not.toHaveBeenCalled();
  });

  it('treats a cache miss as zero requests so far', async () => {
    mockCache.get.mockResolvedValue(undefined);

    const result = await guard.canActivate(
      makeContext({ id: 'proj_2' } as Project),
    );

    expect(result).toBe(true);
    expect(mockCache.set).toHaveBeenCalledWith(expect.any(String), 1, 60_000);
  });
});
