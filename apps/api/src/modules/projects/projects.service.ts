import { Injectable } from '@nestjs/common';
import { randomBytes, createHash } from 'crypto';
import { prisma, type Project } from '@notifyre/database';
import { NotFoundError, ForbiddenError } from '../../common/errors';
import type { CreateProjectDto } from './dto/create-project.dto';
import type { CreateApiKeyDto } from './dto/create-api-key.dto';
import type { UpdateProjectDto } from './dto/update-project.dto';

const API_KEY_BYTE_LENGTH = 24;
const KEY_PREFIX_DISPLAY_LENGTH = 13; // e.g. "nfy_test_ab12"

@Injectable()
export class ProjectsService {
  async createProject(dto: CreateProjectDto) {
    // No password-based login exists yet (Phase 2) — this account is only
    // reachable via its project's API keys until real session auth is built.
    const owner = await prisma.user.upsert({
      where: { email: dto.ownerEmail },
      update: {},
      create: {
        email: dto.ownerEmail,
        name: dto.ownerEmail.split('@')[0] ?? dto.ownerEmail,
        passwordHash: randomBytes(32).toString('hex'),
      },
    });

    const project = await prisma.project.create({
      data: {
        name: dto.name,
        ownerId: owner.id,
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

  async updateProject(
    callerProject: Project,
    projectId: string,
    dto: UpdateProjectDto,
  ) {
    this.assertOwnership(callerProject, projectId);
    const project = await prisma.project.update({
      where: { id: projectId },
      data: { name: dto.name },
    });
    return { id: project.id, name: project.name, mode: project.mode };
  }

  async createApiKey(
    callerProject: Project,
    projectId: string,
    dto: CreateApiKeyDto,
  ) {
    this.assertOwnership(callerProject, projectId);
    return this.issueApiKey(projectId, dto.name, callerProject.mode);
  }

  async listApiKeys(callerProject: Project, projectId: string) {
    this.assertOwnership(callerProject, projectId);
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

  async revokeApiKey(callerProject: Project, projectId: string, keyId: string) {
    this.assertOwnership(callerProject, projectId);
    const result = await prisma.apiKey.updateMany({
      where: { id: keyId, projectId },
      data: { revokedAt: new Date() },
    });
    if (result.count === 0) throw new NotFoundError('API key');
  }

  private assertOwnership(callerProject: Project, projectId: string) {
    if (callerProject.id !== projectId) {
      throw new ForbiddenError(
        "This API key doesn't grant access to that project",
      );
    }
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
