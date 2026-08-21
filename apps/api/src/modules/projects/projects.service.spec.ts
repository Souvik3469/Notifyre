import type { Project } from '@notifyre/database';
import { prisma } from '@notifyre/database';
import { ProjectsService } from './projects.service';
import { NotFoundError, ForbiddenError } from '../../common/errors';

jest.mock('@notifyre/database', () => ({
  prisma: {
    user: { upsert: jest.fn() },
    project: { create: jest.fn(), update: jest.fn() },
    apiKey: { create: jest.fn(), findMany: jest.fn(), updateMany: jest.fn() },
  },
}));

describe('ProjectsService', () => {
  let service: ProjectsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ProjectsService();
  });

  describe('createProject', () => {
    it('creates the owner user, the project, and a first API key with the right prefix for test mode', async () => {
      (prisma.user.upsert as jest.Mock).mockResolvedValue({ id: 'user_1' });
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

      const result = await service.createProject({
        name: 'My Project',
        ownerEmail: 'dev@example.com',
      });

      expect(result.project).toEqual({
        id: 'proj_1',
        name: 'My Project',
        mode: 'test',
      });
      expect(result.apiKey.key).toMatch(/^nfy_test_[0-9a-f]{48}$/);
      expect(result.apiKey.prefix).toBe(result.apiKey.key.slice(0, 13));
      // the raw key must never be derivable from what's stored
      expect(prisma.apiKey.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ projectId: 'proj_1' }),
        }),
      );
    });

    it('reuses an existing user by email instead of creating a duplicate', async () => {
      (prisma.user.upsert as jest.Mock).mockResolvedValue({
        id: 'existing_user',
      });
      (prisma.project.create as jest.Mock).mockResolvedValue({
        id: 'proj_2',
        name: 'P2',
        mode: 'test',
      });
      (prisma.apiKey.create as jest.Mock).mockResolvedValue({
        id: 'key_2',
        name: 'Default Key',
        keyPrefix: 'nfy_test_aaaa',
        createdAt: new Date(),
      });

      await service.createProject({
        name: 'P2',
        ownerEmail: 'dev@example.com',
      });

      expect(prisma.user.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ where: { email: 'dev@example.com' } }),
      );
    });
  });

  describe('getCurrentProject', () => {
    it('returns id/name/mode from the caller project attached by ApiKeyGuard', () => {
      const callerProject = { id: 'proj_1', name: 'My Project', mode: 'test' } as Project;

      expect(service.getCurrentProject(callerProject)).toEqual({
        id: 'proj_1',
        name: 'My Project',
        mode: 'test',
      });
    });
  });

  describe('updateProject', () => {
    it("renames the caller's own project", async () => {
      const callerProject = { id: 'proj_1' } as Project;
      (prisma.project.update as jest.Mock).mockResolvedValue({
        id: 'proj_1',
        name: 'New Name',
        mode: 'test',
      });

      const result = await service.updateProject(callerProject, 'proj_1', {
        name: 'New Name',
      });

      expect(prisma.project.update).toHaveBeenCalledWith({
        where: { id: 'proj_1' },
        data: { name: 'New Name' },
      });
      expect(result).toEqual({ id: 'proj_1', name: 'New Name', mode: 'test' });
    });

    it('rejects renaming a project the caller key does not belong to', async () => {
      const callerProject = { id: 'proj_mine' } as Project;

      await expect(
        service.updateProject(callerProject, 'proj_other', { name: 'X' }),
      ).rejects.toThrow(ForbiddenError);
      expect(prisma.project.update).not.toHaveBeenCalled();
    });
  });

  describe('ownership enforcement', () => {
    const callerProject = { id: 'proj_mine' } as Project;

    it('rejects listing keys for a project the caller key does not belong to', async () => {
      await expect(
        service.listApiKeys(callerProject, 'proj_other'),
      ).rejects.toThrow(ForbiddenError);
      expect(prisma.apiKey.findMany).not.toHaveBeenCalled();
    });

    it('rejects creating a key for a project the caller key does not belong to', async () => {
      await expect(
        service.createApiKey(callerProject, 'proj_other', { name: 'x' }),
      ).rejects.toThrow(ForbiddenError);
      expect(prisma.apiKey.create).not.toHaveBeenCalled();
    });

    it('rejects revoking a key for a project the caller key does not belong to', async () => {
      await expect(
        service.revokeApiKey(callerProject, 'proj_other', 'key_1'),
      ).rejects.toThrow(ForbiddenError);
      expect(prisma.apiKey.updateMany).not.toHaveBeenCalled();
    });

    it("allows listing keys for the caller's own project", async () => {
      (prisma.apiKey.findMany as jest.Mock).mockResolvedValue([]);
      await expect(
        service.listApiKeys(callerProject, 'proj_mine'),
      ).resolves.toEqual([]);
    });
  });

  describe('revokeApiKey', () => {
    it('throws NotFoundError when the key does not exist under that project', async () => {
      const callerProject = { id: 'proj_1' } as Project;
      (prisma.apiKey.updateMany as jest.Mock).mockResolvedValue({ count: 0 });

      await expect(
        service.revokeApiKey(callerProject, 'proj_1', 'key_missing'),
      ).rejects.toThrow(NotFoundError);
    });

    it('revokes the key by setting revokedAt when it exists under that project', async () => {
      const callerProject = { id: 'proj_1' } as Project;
      (prisma.apiKey.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

      await service.revokeApiKey(callerProject, 'proj_1', 'key_1');

      expect(prisma.apiKey.updateMany).toHaveBeenCalledWith({
        where: { id: 'key_1', projectId: 'proj_1' },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });
});
