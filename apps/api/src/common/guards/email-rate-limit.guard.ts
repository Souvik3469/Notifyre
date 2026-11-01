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

const WINDOW_MS = 15 * 60 * 1000; // matches the IP limiters' window
const MAX_ATTEMPTS = 10; // per email address per window, regardless of source IP

export function emailRateLimitKey(email: string, windowStart: number): string {
  return `ratelimit:email:${email}:${windowStart}`;
}

/**
 * Rate limits by the email address in the request body, independent of source IP.
 *
 * The existing IpRateLimitGuard/AuthRateLimitGuard bucket by IP, which a
 * residential-proxy pool defeats for free. Bucketing by the targeted account
 * instead means a distributed credential-stuffing run against one user hits a
 * ceiling no matter how many IPs it comes from — the attacker cannot spread the
 * cost of attacking a single account across their pool.
 *
 * On signup this slows repeated probing of one address, but it is **not** a fix
 * for the enumeration finding (security-audit.md #4): building a list costs one
 * request per address, which no per-address limit can catch. Closing that
 * properly needs signup to stop distinguishing taken from free addresses, which
 * is a product decision about the signup flow, not a guard.
 */
@Injectable()
export class EmailRateLimitGuard implements CanActivate {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const raw = (request.body as { email?: unknown } | undefined)?.email;

    // No usable address means nothing to bucket on; the DTO validation that runs
    // after guards will reject it anyway.
    if (typeof raw !== 'string' || raw.length === 0) return true;

    const email = raw.trim().toLowerCase();
    const windowStart = Math.floor(Date.now() / WINDOW_MS);
    const key = emailRateLimitKey(email, windowStart);

    const current = (await this.cache.get<number>(key)) ?? 0;
    if (current >= MAX_ATTEMPTS) {
      throw new RateLimitError(
        'Too many attempts for this email address — try again later',
      );
    }

    await this.cache.set(key, current + 1, WINDOW_MS);
    return true;
  }
}

export {
  WINDOW_MS as EMAIL_RATE_LIMIT_WINDOW_MS,
  MAX_ATTEMPTS as EMAIL_RATE_LIMIT_MAX_ATTEMPTS,
};
