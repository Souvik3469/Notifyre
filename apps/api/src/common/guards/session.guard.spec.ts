import type { ExecutionContext } from '@nestjs/common';
import { SessionGuard } from './session.guard';
import { UnauthorizedError } from '../errors';
import { prisma } from '@notifyre/database';

jest.mock('@notifyre/database', () => ({
  prisma: { user: { findUnique: jest.fn() } },
}));

function makeContext(signedCookies: Record<string, string>): ExecutionContext {
  const request: Record<string, unknown> = { signedCookies };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('SessionGuard', () => {
  let redis: { get: jest.Mock; expire: jest.Mock };
  let guard: SessionGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    redis = { get: jest.fn(), expire: jest.fn() };
    guard = new SessionGuard(redis as never);
  });

  it('rejects a request with no session cookie', async () => {
    await expect(guard.canActivate(makeContext({}))).rejects.toThrow(
      UnauthorizedError,
    );
  });

  it('rejects a token not found in redis', async () => {
    redis.get.mockResolvedValue(null);

    await expect(
      guard.canActivate(makeContext({ notifyre_session: 'badtoken' })),
    ).rejects.toThrow(UnauthorizedError);
  });

  it('rejects a token whose user no longer exists', async () => {
    redis.get.mockResolvedValue('user_1');
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(
      guard.canActivate(makeContext({ notifyre_session: 'sometoken' })),
    ).rejects.toThrow(UnauthorizedError);
  });

  it('attaches the user and slides the session TTL on success', async () => {
    redis.get.mockResolvedValue('user_1');
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'user_1' });
    const context = makeContext({ notifyre_session: 'sometoken' });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(redis.expire).toHaveBeenCalledWith(
      'session:sometoken',
      7 * 24 * 60 * 60,
    );
    expect(context.switchToHttp().getRequest().user).toEqual({
      id: 'user_1',
    });
  });
});
