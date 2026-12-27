import { Injectable, Inject } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { randomBytes, createHash } from 'crypto';
import { prisma, type Project, type User } from '@notifyre/database';
import { NotFoundError, ForbiddenError } from '../../common/errors';
import type { CreateProjectDto } from './dto/create-project.dto';
import type { CreateApiKeyDto } from './dto/create-api-key.dto';
import type { UpdateProjectDto } from './dto/update-project.dto';

const API_KEY_BYTE_LENGTH = 24;
const KEY_PREFIX_DISPLAY_LENGTH = 13; // e.g. "nfy_test_ab12"

@Injectable()
export class ProjectsService {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async createProject(user: User, dto: CreateProjectDto) {
    const project = await prisma.project.create({
      data: {
        name: dto.name,
        ownerId: user.id,
        mode: 'test',
        defaultChannels: ['inapp'],
      },
    });

    const apiKey = await this.issueApiKey(
      project.id,
      'Default Key',
      project.mode,
    );

    return {
      project: { id: project.id, name: project.name, mode: project.mode },
      apiKey,
    };
  }

  getCurrentProject(callerProject: Project) {
    return {
      id: callerProject.id,
      name: callerProject.name,
      mode: callerProject.mode,
    };
  }

  async updateProject(user: User, projectId: string, dto: UpdateProjectDto) {
    await this.assertOwnership(user, projectId);
    const project = await prisma.project.update({
      where: { id: projectId },
      data: { name: dto.name },
    });
    return { id: project.id, name: project.name, mode: project.mode };
  }

  async createApiKey(user: User, projectId: string, dto: CreateApiKeyDto) {
    const project = await this.assertOwnership(user, projectId);
    return this.issueApiKey(projectId, dto.name, project.mode);
  }

  async listApiKeys(user: User, projectId: string) {
    await this.assertOwnership(user, projectId);
    return prisma.apiKey.findMany({
      where: { projectId },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        lastUsedAt: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeApiKey(user: User, projectId: string, keyId: string) {
    await this.assertOwnership(user, projectId);
    const key = await prisma.apiKey.findFirst({
      where: { id: keyId, projectId },
      select: { keyHash: true },
    });
    if (!key) throw new NotFoundError('API key');
    const result = await prisma.apiKey.updateMany({
      where: { id: keyId, projectId },
      data: { revokedAt: new Date() },
    });
    if (result.count === 0) throw new NotFoundError('API key');
    // ApiKeyGuard caches a resolved key for 5 minutes and only checks revokedAt on a cache miss.
    // Drop the entry so a revoked key stops working on the next request, not up to 5 minutes later.
    await this.cache.del(`auth:apikey:${key.keyHash}`);
  }

  private async assertOwnership(
    user: User,
    projectId: string,
  ): Promise<Project> {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project || project.ownerId !== user.id) {
      throw new ForbiddenError("You don't have access to that project");
    }
    return project;
  }

  private async issueApiKey(projectId: string, name: string, mode: string) {
    const prefix = mode === 'live' ? 'nfy_live_' : 'nfy_test_';
    const rawKey = `${prefix}${randomBytes(API_KEY_BYTE_LENGTH).toString('hex')}`;
    const keyHash = createHash('sha256').update(rawKey).digest('hex');

    const record = await prisma.apiKey.create({
      data: {
        projectId,
        name,
        keyHash,
        keyPrefix: rawKey.slice(0, KEY_PREFIX_DISPLAY_LENGTH),
      },
    });

    return {
      id: record.id,
      name: record.name,
      key: rawKey,
      prefix: record.keyPrefix,
      createdAt: record.createdAt,
    };
  }
}
