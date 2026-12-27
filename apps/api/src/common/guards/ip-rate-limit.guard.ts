import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { InjectRedis } from '@nestjs-modules/ioredis';
import type Redis from 'ioredis';
import type { Request } from 'express';
import { RateLimitError } from '../errors';
import { admitInSlidingWindow } from '../redis/sliding-window';

const WINDOW_MS = 15 * 60 * 1000; // sliding 15-minute window (security-audit.md #11)
const MAX_REQUESTS = 10; // per IP per window — for routes with no project context yet (e.g. public signup)

export function ipRateLimitKey(ip: string): string {
  return `ratelimit:ip:${ip}`;
}

@Injectable()
export class IpRateLimitGuard implements CanActivate {
  constructor(@InjectRedis() private readonly redis: Redis) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const admitted = await admitInSlidingWindow(
      this.redis,
      ipRateLimitKey(request.ip ?? ''),
      MAX_REQUESTS,
      WINDOW_MS,
    );
    if (!admitted) throw new RateLimitError();
    return true;
  }
}

export {
  WINDOW_MS as IP_RATE_LIMIT_WINDOW_MS,
  MAX_REQUESTS as IP_RATE_LIMIT_MAX_REQUESTS,
};
