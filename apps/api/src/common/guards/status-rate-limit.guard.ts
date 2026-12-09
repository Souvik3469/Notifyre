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

const WINDOW_MS = 60 * 1000; // 1-minute window
// Generous on purpose: the dashboard status page and uptime monitors poll every few seconds and
// never come near this. It only stops one client hammering the endpoint, since every call runs a
// real database query and a Redis PING.
const MAX_REQUESTS = 60;

@Injectable()
export class StatusRateLimitGuard implements CanActivate {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const windowStart = Math.floor(Date.now() / WINDOW_MS);
    const key = `ratelimit:status:${request.ip}:${windowStart}`;

    const current = (await this.cache.get<number>(key)) ?? 0;
    if (current >= MAX_REQUESTS) throw new RateLimitError();

    await this.cache.set(key, current + 1, WINDOW_MS);
    return true;
  }
}
