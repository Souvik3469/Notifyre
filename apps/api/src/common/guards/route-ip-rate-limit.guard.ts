import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import type { Request } from 'express';
import { RateLimitError } from '../errors';

export interface RouteIpRateLimitOptions {
  /** Names the route's own counter. Must be unique per limited route. */
  route: string;
  maxRequests: number;
  windowMs: number;
}

const ROUTE_IP_RATE_LIMIT = 'routeIpRateLimit';

export function routeIpRateLimitKey(
  route: string,
  ip: string,
  windowStart: number,
): string {
  return `ratelimit:ip:${route}:${ip}:${windowStart}`;
}

/**
 * Limits a public route per client IP, on a counter that belongs to that route alone.
 *
 * IpRateLimitGuard keys on `ratelimit:ip:{ip}:{window}` with no route in it, so every route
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
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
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
    const windowStart = Math.floor(Date.now() / options.windowMs);
    const key = routeIpRateLimitKey(
      options.route,
      request.ip ?? '',
      windowStart,
    );

    const current = (await this.cache.get<number>(key)) ?? 0;
    if (current >= options.maxRequests) throw new RateLimitError();

    await this.cache.set(key, current + 1, options.windowMs);
    return true;
  }
}
