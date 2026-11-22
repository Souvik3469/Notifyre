import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { InjectRedis } from '@nestjs-modules/ioredis';
import type Redis from 'ioredis';
import type { Request } from 'express';
import { RateLimitError } from '../errors';
import { incrementWithTtl } from '../redis/atomic-counter';
import type { Project } from '@notifyre/database';

// Fixed 1-minute window, not sliding: a burst straddling a window boundary can reach
// about 2x the limit (security-audit.md #11).
const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS = 100; // per project per window

export function globalRateLimitKey(
  projectId: string,
  windowStart: number,
): string {
  return `ratelimit:global:${projectId}:${windowStart}`;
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

    const windowStart = Math.floor(Date.now() / WINDOW_MS);
    const count = await incrementWithTtl(
      this.redis,
      globalRateLimitKey(project.id, windowStart),
      WINDOW_MS,
    );
    if (count > MAX_REQUESTS) throw new RateLimitError();
    return true;
  }
}

export {
  WINDOW_MS as GLOBAL_RATE_LIMIT_WINDOW_MS,
  MAX_REQUESTS as GLOBAL_RATE_LIMIT_MAX_REQUESTS,
};
