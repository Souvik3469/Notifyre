import { prisma } from '@notifyre/database';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { DuplicateError, InvalidCredentialsError } from '../../common/errors';

jest.mock('@notifyre/database', () => ({
  prisma: {
    user: { findUnique: jest.fn(), create: jest.fn() },
    project: { findFirst: jest.fn() },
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
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'existing' });

      await expect(
        service.signup({ email: 'dev@example.com', password: 'password123', name: 'Dev' }),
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
        service.login({ email: 'nobody@example.com', password: 'x' }, '1.2.3.4'),
      ).rejects.toThrow(InvalidCredentialsError);
      expect(cache.set).toHaveBeenCalledWith('authfail:1.2.3.4', 1, 15 * 60 * 1000);
    });

    it('rejects a wrong password and records the failed attempt', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user_1',
        passwordHash: 'hashed',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);
      cache.get.mockResolvedValue(2);

      await expect(
        service.login({ email: 'dev@example.com', password: 'wrong' }, '1.2.3.4'),
      ).rejects.toThrow(InvalidCredentialsError);
      expect(cache.set).toHaveBeenCalledWith('authfail:1.2.3.4', 3, 15 * 60 * 1000);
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
    it('deletes the session key from redis', async () => {
      await service.logout('sometoken');
      expect(redis.del).toHaveBeenCalledWith('session:sometoken');
    });
  });

  describe('me', () => {
    it("returns the user plus their first project, or null if they have none", async () => {
      (prisma.project.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await service.me({
        id: 'user_1',
        email: 'dev@example.com',
        name: 'Dev',
        emailVerified: false,
      } as never);

      expect(result.project).toBeNull();
      expect(result.user.id).toBe('user_1');
    });
  });
});
