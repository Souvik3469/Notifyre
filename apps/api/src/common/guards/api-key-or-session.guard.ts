import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { InjectRedis } from '@nestjs-modules/ioredis';
import type Redis from 'ioredis';
import type { Request } from 'express';
import { prisma, type Project } from '@notifyre/database';
import { ApiKeyGuard } from './api-key.guard';
import {
  SessionGuard,
  SESSION_TTL_SECONDS,
  activeProjectKey,
  extractSessionToken,
} from './session.guard';
import { ForbiddenError } from '../errors';

/**
 * Project-scoped read/write routes (notifications, templates, preferences, analytics) are called
 * two different ways: the SDK/webhooks with a project API key, and the dashboard with a logged-in
 * session. Each request only ever presents one credential, resolved to the same `request.project`
 * — this isn't mixing trust, it's supporting two caller types on the same data.
 */
@Injectable()
export class ApiKeyOrSessionGuard implements CanActivate {
  constructor(
    private readonly apiKeyGuard: ApiKeyGuard,
    private readonly sessionGuard: SessionGuard,
    @InjectRedis() private readonly redis: Redis,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();

    if (request.headers.authorization) {
      return this.apiKeyGuard.canActivate(context);
    }

    await this.sessionGuard.canActivate(context);
    const user = (request as Request & { user: { id: string } }).user;
    const token = extractSessionToken(request);

    let project: Project | null = null;
    const activeId = token
      ? await this.redis.get(activeProjectKey(token))
      : null;
    if (activeId) {
      project = await prisma.project.findFirst({
        where: { id: activeId, ownerId: user.id },
      });
      if (project && token)
        await this.redis.expire(activeProjectKey(token), SESSION_TTL_SECONDS);
    }
    if (!project) {
      project = await prisma.project.findFirst({
        where: { ownerId: user.id },
        orderBy: { createdAt: 'asc' },
      });
    }
    if (!project) throw new ForbiddenError('No project found for this account');

    (request as Request & { project: unknown }).project = project;
    return true;
  }
}
