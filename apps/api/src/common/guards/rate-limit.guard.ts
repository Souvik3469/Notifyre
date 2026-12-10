import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { InjectRedis } from '@nestjs-modules/ioredis';
import type Redis from 'ioredis';
import type { Request } from 'express';
import { RateLimitError } from '../errors';
import { admitInSlidingWindow } from '../redis/sliding-window';
import type { Project } from '@notifyre/database';

// Sliding 1-minute window: at most 100 requests in any 60 seconds (security-audit.md #11).
const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS = 100; // per project per window

export function globalRateLimitKey(projectId: string): string {
  return `ratelimit:global:${projectId}`;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(@InjectRedis() private readonly redis: Redis) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { project: Project }>();
    const project = request.project;

    // ApiKeyGuard must run before this — if no project attached, skip (ApiKeyGuard will reject)
    if (!project) return true;

    const admitted = await admitInSlidingWindow(
      this.redis,
      globalRateLimitKey(project.id),
      MAX_REQUESTS,
      WINDOW_MS,
    );
    if (!admitted) throw new RateLimitError();
    return true;
  }
}

export {
  WINDOW_MS as GLOBAL_RATE_LIMIT_WINDOW_MS,
  MAX_REQUESTS as GLOBAL_RATE_LIMIT_MAX_REQUESTS,
};
