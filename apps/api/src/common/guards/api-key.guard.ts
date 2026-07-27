import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Inject,
  Logger,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import type { Request } from 'express';
import { createHash } from 'crypto';
import { UnauthorizedError } from '../errors';
import { prisma } from '@notifyre/database';

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly logger = new Logger(ApiKeyGuard.name);

  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const apiKey = this.extractApiKey(request);

    if (!apiKey) throw new UnauthorizedError();

    const project = await this.resolveProject(apiKey);
    (request as Request & { project: unknown }).project = project;

    return true;
  }

  private extractApiKey(request: Request): string | null {
    const authHeader = request.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) return null;
    return authHeader.slice(7);
  }

  private async resolveProject(apiKey: string) {
    const keyHash = createHash('sha256').update(apiKey).digest('hex');
    const cacheKey = `auth:apikey:${keyHash}`;

    const cached = await this.cache.get<{ project: unknown }>(cacheKey);
    if (cached) return cached.project;

    const apiKeyRecord = await prisma.apiKey.findUnique({
      where: { keyHash },
      include: { project: true },
    });

    if (!apiKeyRecord || apiKeyRecord.revokedAt) {
      throw new UnauthorizedError();
    }

    if (apiKeyRecord.expiresAt && apiKeyRecord.expiresAt < new Date()) {
      throw new UnauthorizedError('API key has expired');
    }

    // Update last used timestamp (fire and forget)
    prisma.apiKey
      .update({
        where: { id: apiKeyRecord.id },
        data: { lastUsedAt: new Date() },
      })
      .catch((err) => this.logger.error('Failed to update lastUsedAt', err));

    await this.cache.set(
      cacheKey,
      { project: apiKeyRecord.project },
      CACHE_TTL_MS,
    );

    return apiKeyRecord.project;
  }
}
