import type { ExecutionContext } from '@nestjs/common';
import { ApiKeyGuard } from './api-key.guard';
import { UnauthorizedError } from '../errors';
import { prisma } from '@notifyre/database';

jest.mock('@notifyre/database', () => ({
  prisma: {
    apiKey: {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue(undefined),
    },
  },
}));

function makeContext(headers: Record<string, string>): ExecutionContext {
  const request: Record<string, unknown> = { headers };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('ApiKeyGuard', () => {
  const mockCache = { get: jest.fn(), set: jest.fn() };
  let guard: ApiKeyGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    guard = new ApiKeyGuard(mockCache as never);
  });

  it('rejects a request with no Authorization header', async () => {
    await expect(guard.canActivate(makeContext({}))).rejects.toThrow(
      UnauthorizedError,
    );
  });

  it('rejects a header that is not "Bearer <key>"', async () => {
    await expect(
      guard.canActivate(makeContext({ authorization: 'Basic abc123' })),
    ).rejects.toThrow(UnauthorizedError);
  });

  it('rejects an unknown key (not found in DB)', async () => {
    mockCache.get.mockResolvedValue(undefined);
    (prisma.apiKey.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(
      guard.canActivate(
        makeContext({ authorization: 'Bearer nfy_test_unknown' }),
      ),
    ).rejects.toThrow(UnauthorizedError);
  });

  it('rejects a revoked key', async () => {
    mockCache.get.mockResolvedValue(undefined);
    (prisma.apiKey.findUnique as jest.Mock).mockResolvedValue({
      id: 'key_1',
      revokedAt: new Date(),
      expiresAt: null,
      project: { id: 'proj_1' },
    });

    await expect(
      guard.canActivate(
        makeContext({ authorization: 'Bearer nfy_test_revoked' }),
      ),
    ).rejects.toThrow(UnauthorizedError);
  });

  it('rejects an expired key with the specific expiry message', async () => {
    mockCache.get.mockResolvedValue(undefined);
    (prisma.apiKey.findUnique as jest.Mock).mockResolvedValue({
      id: 'key_1',
      revokedAt: null,
      expiresAt: new Date(Date.now() - 1000),
      project: { id: 'proj_1' },
    });

    // AppException puts the human-readable message in getResponse().error.message,
    // not on the JS Error's own .message (which NestJS sets to the HTTP status phrase).
    await expect(
      guard.canActivate(
        makeContext({ authorization: 'Bearer nfy_test_expired' }),
      ),
    ).rejects.toMatchObject({
      response: { error: { message: 'API key has expired' } },
    });
  });

  it('accepts a valid key and attaches the project to the request', async () => {
    mockCache.get.mockResolvedValue(undefined);
    const project = { id: 'proj_1', name: 'Test Project' };
    (prisma.apiKey.findUnique as jest.Mock).mockResolvedValue({
      id: 'key_1',
      revokedAt: null,
      expiresAt: null,
      project,
    });

    const request: Record<string, unknown> = {
      headers: { authorization: 'Bearer nfy_test_valid' },
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    const result = await guard.canActivate(context);

    expect(result).toBe(true);
    expect(request['project']).toEqual(project);
    expect(mockCache.set).toHaveBeenCalled();
  });

  it('uses the cached project and skips the DB lookup on a cache hit', async () => {
    const cachedProject = { id: 'proj_cached' };
    mockCache.get.mockResolvedValue({ project: cachedProject });

    const request: Record<string, unknown> = {
      headers: { authorization: 'Bearer nfy_test_cached' },
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    const result = await guard.canActivate(context);

    expect(result).toBe(true);
    expect(request['project']).toEqual(cachedProject);
    expect(prisma.apiKey.findUnique).not.toHaveBeenCalled();
  });
});
