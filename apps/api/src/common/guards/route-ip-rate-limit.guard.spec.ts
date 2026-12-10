import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RouteIpRateLimitGuard } from './route-ip-rate-limit.guard';
import { IpRateLimitGuard } from './ip-rate-limit.guard';
import { RateLimitError } from '../errors';
import {
  fakeSlidingWindowRedis,
  type FakeSlidingWindowRedis,
} from '../../test-support/fake-sliding-window-redis';
import { StatusController } from '../../modules/status/status.controller';
import { AuthController } from '../../modules/auth/auth.controller';

// Drives the guard through the real controllers' decorators, so a route losing its limit (or
// its limit changing) fails here, not just a fixture.
function contextFor(
  ip: string,
  controller: abstract new (...args: never[]) => unknown,
  handler: (...args: never[]) => unknown,
): ExecutionContext {
  return {
    getClass: () => controller,
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => ({ ip }) }),
  } as unknown as ExecutionContext;
}

const statusFrom = (ip: string) =>
  contextFor(ip, StatusController, StatusController.prototype.check);
const googleFrom = (ip: string) =>
  contextFor(ip, AuthController, AuthController.prototype.googleLogin);

describe('RouteIpRateLimitGuard', () => {
  let redis: FakeSlidingWindowRedis;
  let guard: RouteIpRateLimitGuard;

  beforeEach(() => {
    redis = fakeSlidingWindowRedis();
    guard = new RouteIpRateLimitGuard(new Reflector(), redis as never);
  });

  afterEach(() => jest.useRealTimers());

  async function exhaust(ctx: ExecutionContext, times: number) {
    for (let i = 0; i < times; i++) {
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
    }
  }

  it('keeps GET /v1/status at 60 requests per IP per minute', async () => {
    await exhaust(statusFrom('1.1.1.1'), 60);
    await expect(guard.canActivate(statusFrom('1.1.1.1'))).rejects.toThrow(
      RateLimitError,
    );
  });

  it('limits GET /v1/auth/google to 30 requests per IP per 15 minutes', async () => {
    await exhaust(googleFrom('1.1.1.1'), 30);
    await expect(guard.canActivate(googleFrom('1.1.1.1'))).rejects.toThrow(
      RateLimitError,
    );
  });

  it('slides: GET /v1/status refuses a straddling burst, then admits once it ages out', async () => {
    jest.useFakeTimers({ now: 59_900 });
    await exhaust(statusFrom('1.1.1.1'), 60);

    jest.setSystemTime(60_100);
    await expect(guard.canActivate(statusFrom('1.1.1.1'))).rejects.toThrow(
      RateLimitError,
    );

    jest.setSystemTime(59_900 + 60_000 + 1);
    await expect(guard.canActivate(statusFrom('1.1.1.1'))).resolves.toBe(true);
  });

  it('counts each IP separately', async () => {
    await exhaust(googleFrom('1.1.1.1'), 30);
    await expect(guard.canActivate(googleFrom('2.2.2.2'))).resolves.toBe(true);
  });

  it("gives each route its own counter: exhausting one leaves the other's budget alone", async () => {
    await exhaust(googleFrom('1.1.1.1'), 30);
    await expect(guard.canActivate(statusFrom('1.1.1.1'))).resolves.toBe(true);
    expect([...redis.sets.keys()].sort()).toEqual([
      'ratelimit:ip:google:1.1.1.1',
      'ratelimit:ip:status:1.1.1.1',
    ]);
  });

  it("never touches signup's IpRateLimitGuard budget", async () => {
    await exhaust(googleFrom('1.1.1.1'), 30);

    // Same Redis for both guards, as in production.
    const signupGuard = new IpRateLimitGuard(redis as never);
    const signup = {
      switchToHttp: () => ({ getRequest: () => ({ ip: '1.1.1.1' }) }),
    } as unknown as ExecutionContext;
    // Signup's own limit is 10: all 10 must still be available.
    for (let i = 0; i < 10; i++) {
      await expect(signupGuard.canActivate(signup)).resolves.toBe(true);
    }
  });

  it('fails closed when applied to a route without @RouteIpRateLimit', async () => {
    class Bare {
      handler(): void {}
    }
    await expect(
      guard.canActivate(contextFor('1.1.1.1', Bare, Bare.prototype.handler)),
    ).rejects.toThrow('without @RouteIpRateLimit');
  });
});
