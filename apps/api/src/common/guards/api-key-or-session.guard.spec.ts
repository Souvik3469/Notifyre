import type { ExecutionContext } from '@nestjs/common';
import { ApiKeyOrSessionGuard } from './api-key-or-session.guard';
import { ApiKeyGuard } from './api-key.guard';
import { SessionGuard } from './session.guard';
import { ForbiddenError } from '../errors';
import { prisma } from '@notifyre/database';

jest.mock('@notifyre/database', () => ({
  prisma: { project: { findFirst: jest.fn() } },
}));

function makeContext(request: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('ApiKeyOrSessionGuard', () => {
  let apiKeyGuard: { canActivate: jest.Mock };
  let sessionGuard: { canActivate: jest.Mock };
  let redis: { get: jest.Mock; expire: jest.Mock };
  let guard: ApiKeyOrSessionGuard;

  function makeSessionRequest(): Record<string, unknown> {
    return { headers: {}, signedCookies: { notifyre_session: 'sometoken' } };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    apiKeyGuard = { canActivate: jest.fn() };
    sessionGuard = { canActivate: jest.fn() };
    redis = { get: jest.fn(), expire: jest.fn() };
    guard = new ApiKeyOrSessionGuard(
      apiKeyGuard as unknown as ApiKeyGuard,
      sessionGuard as unknown as SessionGuard,
      redis as never,
    );
    sessionGuard.canActivate.mockImplementation((ctx: ExecutionContext) => {
      const req = ctx.switchToHttp().getRequest<Record<string, unknown>>();
      req.user = { id: 'user_1' };
      return true;
    });
  });

  it('delegates to ApiKeyGuard when an Authorization header is present', async () => {
    apiKeyGuard.canActivate.mockResolvedValue(true);
    const request = { headers: { authorization: 'Bearer nfy_test_x' } };

    await expect(guard.canActivate(makeContext(request))).resolves.toBe(true);
    expect(apiKeyGuard.canActivate).toHaveBeenCalled();
    expect(sessionGuard.canActivate).not.toHaveBeenCalled();
  });

  it('falls back to the first-owned project when no active-project pointer is set', async () => {
    redis.get.mockResolvedValue(null);
    (prisma.project.findFirst as jest.Mock).mockResolvedValue({
      id: 'proj_1',
      ownerId: 'user_1',
    });
    const request = makeSessionRequest();

    await expect(guard.canActivate(makeContext(request))).resolves.toBe(true);
    expect(request.project).toEqual({ id: 'proj_1', ownerId: 'user_1' });
  });

  it('resolves the active project from redis and slides its TTL, instead of always the first', async () => {
    redis.get.mockResolvedValue('proj_2');
    (prisma.project.findFirst as jest.Mock).mockResolvedValue({
      id: 'proj_2',
      ownerId: 'user_1',
    });
    const request = makeSessionRequest();

    await expect(guard.canActivate(makeContext(request))).resolves.toBe(true);
    expect(prisma.project.findFirst).toHaveBeenCalledWith({
      where: { id: 'proj_2', ownerId: 'user_1' },
    });
    expect(redis.expire).toHaveBeenCalledWith(
      'session:sometoken:project',
      7 * 24 * 60 * 60,
    );
    expect(request.project).toEqual({ id: 'proj_2', ownerId: 'user_1' });
  });

  it('falls back to the first-owned project if the active-project pointer no longer resolves', async () => {
    redis.get.mockResolvedValue('proj_stale');
    (prisma.project.findFirst as jest.Mock)
      .mockResolvedValueOnce(null) // the stale-pointer lookup
      .mockResolvedValueOnce({ id: 'proj_1', ownerId: 'user_1' }); // the fallback lookup
    const request = makeSessionRequest();

    await expect(guard.canActivate(makeContext(request))).resolves.toBe(true);
    expect(request.project).toEqual({ id: 'proj_1', ownerId: 'user_1' });
    expect(redis.expire).not.toHaveBeenCalled();
  });

  it('rejects a valid session with no project yet', async () => {
    redis.get.mockResolvedValue(null);
    (prisma.project.findFirst as jest.Mock).mockResolvedValue(null);
    const request = makeSessionRequest();

    await expect(guard.canActivate(makeContext(request))).rejects.toThrow(
      ForbiddenError,
    );
  });
});
