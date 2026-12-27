import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRedis } from '@nestjs-modules/ioredis';
import type Redis from 'ioredis';
import type { Request } from 'express';
import { RateLimitError } from '../errors';
import { admitInSlidingWindow } from '../redis/sliding-window';

export interface RouteIpRateLimitOptions {
  /** Names the route's own counter. Must be unique per limited route. */
  route: string;
  maxRequests: number;
  windowMs: number;
}

const ROUTE_IP_RATE_LIMIT = 'routeIpRateLimit';

export function routeIpRateLimitKey(route: string, ip: string): string {
  return `ratelimit:ip:${route}:${ip}`;
}

/**
 * Limits a public route per client IP, on a sliding window that belongs to that route alone.
 *
 * IpRateLimitGuard keys on `ratelimit:ip:{ip}` with no route in it, so every route
 * it guards shares one budget. Putting it on GET /v1/auth/google ate signup's quota and broke
 * the e2e signup tests (security-audit.md #15). This one puts the route name in the key, so a
 * limit here never spends another route's budget. Route names are plain words, which cannot be
 * mistaken for an IPv4 or IPv6 address in IpRateLimitGuard's key.
 */
export function RouteIpRateLimit(
  options: RouteIpRateLimitOptions,
): MethodDecorator & ClassDecorator {
  return applyDecorators(
    SetMetadata(ROUTE_IP_RATE_LIMIT, options),
    UseGuards(RouteIpRateLimitGuard),
  );
}

@Injectable()
export class RouteIpRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectRedis() private readonly redis: Redis,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<
      RouteIpRateLimitOptions | undefined
    >(ROUTE_IP_RATE_LIMIT, [context.getHandler(), context.getClass()]);
    // Applied without @RouteIpRateLimit: a wiring mistake. Fail closed rather than run unlimited.
    if (!options) {
      throw new Error('RouteIpRateLimitGuard used without @RouteIpRateLimit');
    }

    const request = context.switchToHttp().getRequest<Request>();
    const admitted = await admitInSlidingWindow(
      this.redis,
      routeIpRateLimitKey(options.route, request.ip ?? ''),
      options.maxRequests,
      options.windowMs,
    );
    if (!admitted) throw new RateLimitError();
    return true;
  }
}
