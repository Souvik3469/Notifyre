import { prisma } from '@notifyre/database';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import {
  BreachedPasswordError,
  DuplicateError,
  ForbiddenError,
  InvalidCredentialsError,
  UnauthorizedError,
  UnprocessableError,
} from '../../common/errors';

jest.mock('@notifyre/database', () => ({
  prisma: {
    user: { findUnique: jest.fn(), create: jest.fn() },
    project: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
  },
}));

jest.mock('bcrypt', () => ({
  hash: jest.fn(),
  compare: jest.fn(),
}));

const GOOGLE_CONFIG: Record<string, string> = {
  'google.clientId': 'test-client-id',
  'google.clientSecret': 'test-client-secret',
  'google.callbackUrl': 'http://localhost:3001/v1/auth/google/callback',
};

describe('AuthService', () => {
  let redis: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let configService: { get: jest.Mock };
  let pwnedPasswords: { isPwned: jest.Mock };
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    redis = { get: jest.fn(), set: jest.fn(), del: jest.fn() };
    configService = { get: jest.fn((key: string) => GOOGLE_CONFIG[key]) };
    pwnedPasswords = { isPwned: jest.fn().mockResolvedValue(false) };
    service = new AuthService(
      redis as never,
      configService as never,
      pwnedPasswords as never,
    );
  });

  describe('signup', () => {
    it('rejects an email already in use', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'existing',
      });

      await expect(
        service.signup({
          email: 'dev@example.com',
          password: 'password123',
          name: 'Dev',
        }),
      ).rejects.toThrow(DuplicateError);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    // security-audit.md #14
    it('rejects a password found in a known breach, before hashing or creating anything', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      pwnedPasswords.isPwned.mockResolvedValue(true);

      await expect(
        service.signup({
          email: 'dev@example.com',
          password: 'password123',
          name: 'Dev',
        }),
      ).rejects.toThrow(BreachedPasswordError);
      expect(pwnedPasswords.isPwned).toHaveBeenCalledWith('password123');
      expect(bcrypt.hash).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    // #4 is accepted risk: a taken email must answer exactly as before, whatever the password.
    it('still answers a taken email with the duplicate error, without checking the password', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'existing',
      });
      pwnedPasswords.isPwned.mockResolvedValue(true);

      await expect(
        service.signup({
          email: 'dev@example.com',
          password: 'password123',
          name: 'Dev',
        }),
      ).rejects.toThrow(DuplicateError);
      expect(pwnedPasswords.isPwned).not.toHaveBeenCalled();
    });

    it('turns a lost race on the email unique index into the same 409, not a 500', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed');
      (prisma.user.create as jest.Mock).mockRejectedValue(
        Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
      );

      await expect(
        service.signup({
          email: 'dev@example.com',
          password: 'password123',
          name: 'Dev',
        }),
      ).rejects.toThrow(DuplicateError);
      expect(redis.set).not.toHaveBeenCalled();
    });

    it('rethrows a create failure that is not a unique violation', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed');
      (prisma.user.create as jest.Mock).mockRejectedValue(new Error('db down'));

      await expect(
        service.signup({
          email: 'dev@example.com',
          password: 'password123',
          name: 'Dev',
        }),
      ).rejects.toThrow('db down');
    });

    it('hashes the password, creates the user, and starts a session', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed');
      (prisma.user.create as jest.Mock).mockResolvedValue({
        id: 'user_1',
        email: 'dev@example.com',
        name: 'Dev',
        emailVerified: false,
      });

      const result = await service.signup({
        email: 'dev@example.com',
        password: 'password123',
        name: 'Dev',
      });

      expect(bcrypt.hash).toHaveBeenCalledWith('password123', 12);
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: { email: 'dev@example.com', name: 'Dev', passwordHash: 'hashed' },
      });
      expect(redis.set).toHaveBeenCalledWith(
        expect.stringMatching(/^session:[0-9a-f]{64}$/),
        'user_1',
        'EX',
        7 * 24 * 60 * 60,
      );
      expect(result.token).toMatch(/^[0-9a-f]{64}$/);
      expect(result.user).toEqual({
        id: 'user_1',
        email: 'dev@example.com',
        name: 'Dev',
        emailVerified: false,
      });
    });
  });

  describe('login', () => {
    it('rejects an unknown email without revealing that it is unknown', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        service.login(
          { email: 'nobody@example.com', password: 'x' },
          '1.2.3.4',
        ),
      ).rejects.toThrow(InvalidCredentialsError);
    });

    // AuthRateLimitGuard counted the attempt before login() ran, so a failure must
    // leave that count alone. Clearing it here would undo the lockout.
    it("rejects a wrong password and leaves the guard's attempt count in place", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user_1',
        passwordHash: 'hashed',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(
        service.login(
          { email: 'dev@example.com', password: 'wrong' },
          '1.2.3.4',
        ),
      ).rejects.toThrow(InvalidCredentialsError);
      expect(redis.del).not.toHaveBeenCalled();
      expect(redis.set).not.toHaveBeenCalled();
    });

    it('logs in on a correct password, clearing the failure counter and starting a session', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user_1',
        email: 'dev@example.com',
        name: 'Dev',
        passwordHash: 'hashed',
        emailVerified: true,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = await service.login(
        { email: 'dev@example.com', password: 'correct' },
        '1.2.3.4',
      );

      expect(redis.del).toHaveBeenCalledWith('authfail:1.2.3.4');
      expect(redis.set).toHaveBeenCalled();
      expect(result.user.id).toBe('user_1');
    });
  });

  describe('getGoogleAuthUrl', () => {
    it('rejects when Google credentials are not configured', async () => {
      configService.get.mockReturnValue(undefined);

      await expect(service.getGoogleAuthUrl()).rejects.toThrow(
        UnprocessableError,
      );
      expect(redis.set).not.toHaveBeenCalled();
    });

    it('stores a one-time state token and returns a Google auth URL containing it', async () => {
      const url = await service.getGoogleAuthUrl();

      expect(redis.set).toHaveBeenCalledWith(
        expect.stringMatching(/^oauth:google:state:[0-9a-f]{48}$/),
        '1',
        'EX',
        600,
      );
      const parsed = new URL(url);
      expect(parsed.origin + parsed.pathname).toBe(
        'https://accounts.google.com/o/oauth2/v2/auth',
      );
      expect(parsed.searchParams.get('client_id')).toBe('test-client-id');
      expect(parsed.searchParams.get('state')).toMatch(/^[0-9a-f]{48}$/);
    });
  });

  describe('handleGoogleCallback', () => {
    const originalFetch = global.fetch;

    afterEach(() => {
      global.fetch = originalFetch;
    });

    function mockFetchSequence(
      ...responses: Array<{
        ok: boolean;
        status?: number;
        json: () => unknown;
        text?: () => Promise<string>;
      }>
    ) {
      const fn = jest.fn();
      for (const response of responses) fn.mockResolvedValueOnce(response);
      global.fetch = fn as never;
      return fn;
    }

    it('rejects an invalid or expired state token', async () => {
      redis.get.mockResolvedValue(null);

      await expect(
        service.handleGoogleCallback('some-code', 'bad-state'),
      ).rejects.toThrow(UnauthorizedError);
      expect(redis.del).not.toHaveBeenCalled();
    });

    it('rejects when the token exchange with Google fails', async () => {
      redis.get.mockResolvedValue('1');
      mockFetchSequence({
        ok: false,
        status: 400,
        json: () => ({}),
        text: () => Promise.resolve('{"error":"invalid_grant"}'),
      });

      await expect(
        service.handleGoogleCallback('some-code', 'good-state'),
      ).rejects.toThrow(UnauthorizedError);
      expect(redis.del).toHaveBeenCalledWith('oauth:google:state:good-state');
    });

    it('rejects when the Google userinfo fetch fails', async () => {
      redis.get.mockResolvedValue('1');
      mockFetchSequence(
        { ok: true, json: () => ({ access_token: 'gtok' }) },
        {
          ok: false,
          status: 401,
          json: () => ({}),
          text: () => Promise.resolve('{"error":"invalid_token"}'),
        },
      );

      await expect(
        service.handleGoogleCallback('some-code', 'good-state'),
      ).rejects.toThrow(UnauthorizedError);
    });

    it('rejects an unverified Google account email', async () => {
      redis.get.mockResolvedValue('1');
      mockFetchSequence(
        { ok: true, json: () => ({ access_token: 'gtok' }) },
        {
          ok: true,
          json: () => ({ email: 'dev@example.com', email_verified: false }),
        },
      );

      await expect(
        service.handleGoogleCallback('some-code', 'good-state'),
      ).rejects.toThrow(UnprocessableError);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('creates a new user for a first-time Google sign-in', async () => {
      redis.get.mockResolvedValue('1');
      mockFetchSequence(
        { ok: true, json: () => ({ access_token: 'gtok' }) },
        {
          ok: true,
          json: () => ({
            email: 'new@example.com',
            email_verified: true,
            name: 'New Dev',
          }),
        },
      );
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.user.create as jest.Mock).mockResolvedValue({
        id: 'user_new',
        email: 'new@example.com',
        name: 'New Dev',
        emailVerified: true,
      });

      const result = await service.handleGoogleCallback(
        'some-code',
        'good-state',
      );

      expect(prisma.user.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          email: 'new@example.com',
          name: 'New Dev',
          emailVerified: true,
          passwordHash: expect.stringMatching(/^oauth-google:/),
        }),
      });
      expect(result.user.id).toBe('user_new');
      expect(redis.set).toHaveBeenCalledWith(
        expect.stringMatching(/^session:[0-9a-f]{64}$/),
        'user_new',
        'EX',
        7 * 24 * 60 * 60,
      );
    });

    it('auto-links to an existing account with the same email instead of creating a duplicate', async () => {
      redis.get.mockResolvedValue('1');
      mockFetchSequence(
        { ok: true, json: () => ({ access_token: 'gtok' }) },
        {
          ok: true,
          json: () => ({ email: 'dev@example.com', email_verified: true }),
        },
      );
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user_existing',
        email: 'dev@example.com',
        name: 'Existing Dev',
        emailVerified: false,
      });

      const result = await service.handleGoogleCallback(
        'some-code',
        'good-state',
      );

      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(result.user.id).toBe('user_existing');
    });
  });

  describe('logout', () => {
    it('deletes the session key and the active-project pointer from redis', async () => {
      await service.logout('sometoken');
      expect(redis.del).toHaveBeenCalledWith(
        'session:sometoken',
        'session:sometoken:project',
      );
    });
  });

  const user = {
    id: 'user_1',
    email: 'dev@example.com',
    name: 'Dev',
    emailVerified: false,
  } as never;

  describe('me', () => {
    it('returns the user with a null project when they own none', async () => {
      (prisma.project.findMany as jest.Mock).mockResolvedValue([]);
      redis.get.mockResolvedValue(null);

      const result = await service.me(user, 'sometoken');

      expect(result.project).toBeNull();
      expect(result.projects).toEqual([]);
      expect(result.user.id).toBe('user_1');
    });

    it('defaults to the first-created project when no active project is set', async () => {
      const projects = [
        { id: 'proj_1', name: 'A', mode: 'test' },
        { id: 'proj_2', name: 'B', mode: 'test' },
      ];
      (prisma.project.findMany as jest.Mock).mockResolvedValue(projects);
      redis.get.mockResolvedValue(null);

      const result = await service.me(user, 'sometoken');

      expect(result.project).toEqual(projects[0]);
      expect(result.projects).toEqual(projects);
    });

    it('resolves the active project from the redis pointer when one is set', async () => {
      const projects = [
        { id: 'proj_1', name: 'A', mode: 'test' },
        { id: 'proj_2', name: 'B', mode: 'test' },
      ];
      (prisma.project.findMany as jest.Mock).mockResolvedValue(projects);
      redis.get.mockResolvedValue('proj_2');

      const result = await service.me(user, 'sometoken');

      expect(redis.get).toHaveBeenCalledWith('session:sometoken:project');
      expect(result.project).toEqual(projects[1]);
    });

    it('falls back to the first project if the pointer references a project the user no longer has', async () => {
      const projects = [{ id: 'proj_1', name: 'A', mode: 'test' }];
      (prisma.project.findMany as jest.Mock).mockResolvedValue(projects);
      redis.get.mockResolvedValue('proj_stale');

      const result = await service.me(user, 'sometoken');

      expect(result.project).toEqual(projects[0]);
    });
  });

  describe('switchProject', () => {
    it("rejects switching to a project the user doesn't own", async () => {
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'proj_x',
        ownerId: 'someone_else',
      });

      await expect(
        service.switchProject(user, 'sometoken', 'proj_x'),
      ).rejects.toThrow(ForbiddenError);
      expect(redis.set).not.toHaveBeenCalled();
    });

    it('rejects switching to a project that does not exist', async () => {
      (prisma.project.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        service.switchProject(user, 'sometoken', 'proj_missing'),
      ).rejects.toThrow(ForbiddenError);
    });

    it('persists the active-project pointer and returns the fresh me() view on success', async () => {
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'proj_2',
        ownerId: 'user_1',
      });
      (prisma.project.findMany as jest.Mock).mockResolvedValue([
        { id: 'proj_1', name: 'A', mode: 'test' },
        { id: 'proj_2', name: 'B', mode: 'test' },
      ]);
      redis.get.mockResolvedValue('proj_2');

      const result = await service.switchProject(user, 'sometoken', 'proj_2');

      expect(redis.set).toHaveBeenCalledWith(
        'session:sometoken:project',
        'proj_2',
        'EX',
        7 * 24 * 60 * 60,
      );
      expect(result.project?.id).toBe('proj_2');
    });
  });
});
