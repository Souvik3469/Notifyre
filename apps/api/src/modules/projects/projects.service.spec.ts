import type { Project, User } from '@notifyre/database';
import { prisma } from '@notifyre/database';
import { ProjectsService } from './projects.service';
import { NotFoundError, ForbiddenError } from '../../common/errors';

jest.mock('@notifyre/database', () => ({
  prisma: {
    project: { create: jest.fn(), update: jest.fn(), findUnique: jest.fn() },
    apiKey: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
  },
}));

describe('ProjectsService', () => {
  let service: ProjectsService;
  const cache = { del: jest.fn() };
  const user = { id: 'user_1' } as User;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ProjectsService(cache as never);
  });

  describe('createProject', () => {
    it('creates a project owned by the current user, and a first API key with the right prefix for test mode', async () => {
      (prisma.project.create as jest.Mock).mockResolvedValue({
        id: 'proj_1',
        name: 'My Project',
        mode: 'test',
      });
      (prisma.apiKey.create as jest.Mock).mockImplementation(({ data }) =>
        Promise.resolve({
          id: 'key_1',
          name: data.name,
          keyHash: data.keyHash,
          keyPrefix: data.keyPrefix,
          createdAt: new Date('2024-01-01'),
        }),
      );

      const result = await service.createProject(user, { name: 'My Project' });

      expect(prisma.project.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ ownerId: 'user_1' }),
        }),
      );
      expect(result.project).toEqual({
        id: 'proj_1',
        name: 'My Project',
        mode: 'test',
      });
      expect(result.apiKey.key).toMatch(/^nfy_test_[0-9a-f]{48}$/);
      expect(result.apiKey.prefix).toBe(result.apiKey.key.slice(0, 13));
      expect(prisma.apiKey.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ projectId: 'proj_1' }),
        }),
      );
    });
  });

  describe('getCurrentProject', () => {
    it('returns id/name/mode from the caller project attached by ApiKeyGuard', () => {
      const callerProject = {
        id: 'proj_1',
        name: 'My Project',
        mode: 'test',
      } as Project;

      expect(service.getCurrentProject(callerProject)).toEqual({
        id: 'proj_1',
        name: 'My Project',
        mode: 'test',
      });
    });
  });

  describe('updateProject', () => {
    it('renames a project the user owns', async () => {
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'proj_1',
        ownerId: 'user_1',
      });
      (prisma.project.update as jest.Mock).mockResolvedValue({
        id: 'proj_1',
        name: 'New Name',
        mode: 'test',
      });

      const result = await service.updateProject(user, 'proj_1', {
        name: 'New Name',
      });

      expect(prisma.project.update).toHaveBeenCalledWith({
        where: { id: 'proj_1' },
        data: { name: 'New Name' },
      });
      expect(result).toEqual({ id: 'proj_1', name: 'New Name', mode: 'test' });
    });

    it('rejects renaming a project the user does not own', async () => {
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'proj_other',
        ownerId: 'someone_else',
      });

      await expect(
        service.updateProject(user, 'proj_other', { name: 'X' }),
      ).rejects.toThrow(ForbiddenError);
      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it('rejects when the project does not exist at all', async () => {
      (prisma.project.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        service.updateProject(user, 'proj_missing', { name: 'X' }),
      ).rejects.toThrow(ForbiddenError);
    });
  });

  describe('ownership enforcement', () => {
    it('rejects listing keys for a project the user does not own', async () => {
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'proj_other',
        ownerId: 'someone_else',
      });

      await expect(service.listApiKeys(user, 'proj_other')).rejects.toThrow(
        ForbiddenError,
      );
      expect(prisma.apiKey.findMany).not.toHaveBeenCalled();
    });

    it('rejects creating a key for a project the user does not own', async () => {
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'proj_other',
        ownerId: 'someone_else',
      });

      await expect(
        service.createApiKey(user, 'proj_other', { name: 'x' }),
      ).rejects.toThrow(ForbiddenError);
      expect(prisma.apiKey.create).not.toHaveBeenCalled();
    });

    it('rejects revoking a key for a project the user does not own', async () => {
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'proj_other',
        ownerId: 'someone_else',
      });

      await expect(
        service.revokeApiKey(user, 'proj_other', 'key_1'),
      ).rejects.toThrow(ForbiddenError);
      expect(prisma.apiKey.updateMany).not.toHaveBeenCalled();
    });

    it("allows listing keys for the user's own project", async () => {
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'proj_mine',
        ownerId: 'user_1',
      });
      (prisma.apiKey.findMany as jest.Mock).mockResolvedValue([]);

      await expect(service.listApiKeys(user, 'proj_mine')).resolves.toEqual([]);
    });
  });

  describe('revokeApiKey', () => {
    it('throws NotFoundError when the key does not exist under that project', async () => {
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'proj_1',
        ownerId: 'user_1',
      });
      (prisma.apiKey.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        service.revokeApiKey(user, 'proj_1', 'key_missing'),
      ).rejects.toThrow(NotFoundError);
      expect(prisma.apiKey.updateMany).not.toHaveBeenCalled();
      expect(cache.del).not.toHaveBeenCalled();
    });

    it('revokes the key by setting revokedAt when it exists under that project', async () => {
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'proj_1',
        ownerId: 'user_1',
      });
      (prisma.apiKey.findFirst as jest.Mock).mockResolvedValue({
        keyHash: 'hash_1',
      });
      (prisma.apiKey.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

      await service.revokeApiKey(user, 'proj_1', 'key_1');

      expect(prisma.apiKey.updateMany).toHaveBeenCalledWith({
        where: { id: 'key_1', projectId: 'proj_1' },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('drops the cached key so the revoked key fails on the very next request', async () => {
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'proj_1',
        ownerId: 'user_1',
      });
      (prisma.apiKey.findFirst as jest.Mock).mockResolvedValue({
        keyHash: 'hash_1',
      });
      (prisma.apiKey.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

      await service.revokeApiKey(user, 'proj_1', 'key_1');

      expect(cache.del).toHaveBeenCalledWith('auth:apikey:hash_1');
    });
  });
});
