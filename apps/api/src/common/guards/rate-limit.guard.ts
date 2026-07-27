import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Inject,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import type { Request } from 'express';
import { RateLimitError } from '../errors';
import type { Project } from '@notifyre/database';

const WINDOW_MS = 60 * 1000; // 1-minute sliding window
const MAX_REQUESTS = 100; // per API key per window

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { project: Project }>();
    const project = request.project;

    // ApiKeyGuard must run before this — if no project attached, skip (ApiKeyGuard will reject)
    if (!project) return true;

    const windowStart = Math.floor(Date.now() / WINDOW_MS);
    const key = `ratelimit:global:${project.id}:${windowStart}`;

    const current = (await this.cache.get<number>(key)) ?? 0;
    if (current >= MAX_REQUESTS) throw new RateLimitError();

    await this.cache.set(key, current + 1, WINDOW_MS);
    return true;
  }
}
