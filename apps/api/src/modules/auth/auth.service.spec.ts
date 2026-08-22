import { prisma } from '@notifyre/database';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import {
  DuplicateError,
  ForbiddenError,
  InvalidCredentialsError,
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

describe('AuthService', () => {
  let redis: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let cache: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    redis = { get: jest.fn(), set: jest.fn(), del: jest.fn() };
    cache = { get: jest.fn(), set: jest.fn(), del: jest.fn() };
    service = new AuthService(redis as never, cache as never);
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
      cache.get.mockResolvedValue(0);

      await expect(
        service.login(
          { email: 'nobody@example.com', password: 'x' },
          '1.2.3.4',
        ),
      ).rejects.toThrow(InvalidCredentialsError);
      expect(cache.set).toHaveBeenCalledWith(
        'authfail:1.2.3.4',
        1,
        15 * 60 * 1000,
      );
    });

    it('rejects a wrong password and records the failed attempt', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user_1',
        passwordHash: 'hashed',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);
      cache.get.mockResolvedValue(2);

      await expect(
        service.login(
          { email: 'dev@example.com', password: 'wrong' },
          '1.2.3.4',
        ),
      ).rejects.toThrow(InvalidCredentialsError);
      expect(cache.set).toHaveBeenCalledWith(
        'authfail:1.2.3.4',
        3,
        15 * 60 * 1000,
      );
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

      expect(cache.del).toHaveBeenCalledWith('authfail:1.2.3.4');
      expect(redis.set).toHaveBeenCalled();
      expect(result.user.id).toBe('user_1');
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
