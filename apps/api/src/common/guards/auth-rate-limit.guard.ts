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

const WINDOW_MS = 15 * 60 * 1000; // 15-minute window, matches security/guidelines.md
const MAX_FAILED_ATTEMPTS = 10; // per IP per window

export function authFailureCacheKey(ip: string): string {
  return `authfail:${ip}`;
}

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const failures =
      (await this.cache.get<number>(authFailureCacheKey(request.ip ?? ''))) ??
      0;

    if (failures >= MAX_FAILED_ATTEMPTS) {
      throw new RateLimitError(
        'Too many failed login attempts — try again later',
      );
    }

    return true;
  }
}

export { WINDOW_MS as AUTH_RATE_LIMIT_WINDOW_MS };
