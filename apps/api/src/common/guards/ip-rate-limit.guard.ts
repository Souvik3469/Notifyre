import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { InjectRedis } from '@nestjs-modules/ioredis';
import type Redis from 'ioredis';
import type { Request } from 'express';
import { RateLimitError } from '../errors';
import { incrementWithTtl } from '../redis/atomic-counter';

const WINDOW_MS = 15 * 60 * 1000; // fixed 15-minute window
const MAX_REQUESTS = 10; // per IP per window — for routes with no project context yet (e.g. public signup)

export function ipRateLimitKey(ip: string, windowStart: number): string {
  return `ratelimit:ip:${ip}:${windowStart}`;
}

@Injectable()
export class IpRateLimitGuard implements CanActivate {
  constructor(@InjectRedis() private readonly redis: Redis) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const windowStart = Math.floor(Date.now() / WINDOW_MS);
    const count = await incrementWithTtl(
      this.redis,
      ipRateLimitKey(request.ip ?? '', windowStart),
      WINDOW_MS,
    );
    if (count > MAX_REQUESTS) throw new RateLimitError();
    return true;
  }
}

export {
  WINDOW_MS as IP_RATE_LIMIT_WINDOW_MS,
  MAX_REQUESTS as IP_RATE_LIMIT_MAX_REQUESTS,
};
