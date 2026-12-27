import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { InjectRedis } from '@nestjs-modules/ioredis';
import type Redis from 'ioredis';
import type { Request } from 'express';
import { RateLimitError } from '../errors';
import { admitInSlidingWindow } from '../redis/sliding-window';

const WINDOW_MS = 15 * 60 * 1000; // sliding 15-minute window, matches security/guidelines.md
const MAX_FAILED_ATTEMPTS = 10; // per IP per window

export function authFailureCacheKey(ip: string): string {
  return `authfail:${ip}`;
}

/**
 * Locks an IP out of login after 10 attempts that did not succeed.
 *
 * The guard counts the attempt **before** the password is checked, and a successful
 * login deletes the counter (`AuthService.login`). So the count is "attempts since
 * the last success", and an attempt that fails stays counted.
 *
 * Counting afterwards (read here, increment in the service on failure) left a gap:
 * a burst of parallel logins all read 9, all passed, and only then recorded their
 * failures, so the number of guesses one burst could make was unbounded. Reserving
 * the attempt atomically means only the first 10 of a burst can pass.
 *
 * The window slides (security-audit.md #11) and refused attempts are recorded too
 * (`countRejected`), so an IP that keeps guessing stays locked out rather than getting
 * 10 fresh guesses every 15 minutes; it is let back in once fewer than 10 of its
 * attempts fall within the last 15 minutes.
 */
@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  constructor(@InjectRedis() private readonly redis: Redis) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const admitted = await admitInSlidingWindow(
      this.redis,
      authFailureCacheKey(request.ip ?? ''),
      MAX_FAILED_ATTEMPTS,
      WINDOW_MS,
      { countRejected: true },
    );

    if (!admitted) {
      throw new RateLimitError(
        'Too many failed login attempts — try again later',
      );
    }

    return true;
  }
}

export { WINDOW_MS as AUTH_RATE_LIMIT_WINDOW_MS };
