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

const WINDOW_MS = 15 * 60 * 1000; // 15-minute window
const MAX_REQUESTS = 10; // per IP per window — for routes with no project context yet (e.g. public signup)

@Injectable()
export class IpRateLimitGuard implements CanActivate {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const windowStart = Math.floor(Date.now() / WINDOW_MS);
    const key = `ratelimit:ip:${request.ip}:${windowStart}`;

    const current = (await this.cache.get<number>(key)) ?? 0;
    if (current >= MAX_REQUESTS) throw new RateLimitError();

    await this.cache.set(key, current + 1, WINDOW_MS);
    return true;
  }
}
