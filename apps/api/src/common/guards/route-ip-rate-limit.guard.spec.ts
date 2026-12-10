import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RouteIpRateLimitGuard } from './route-ip-rate-limit.guard';
import { IpRateLimitGuard } from './ip-rate-limit.guard';
import { RateLimitError } from '../errors';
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
  let store: Map<string, number>;
  let cache: { get: jest.Mock; set: jest.Mock };
  let guard: RouteIpRateLimitGuard;

  beforeEach(() => {
    store = new Map();
    cache = {
      get: jest.fn((k: string) => Promise.resolve(store.get(k))),
      set: jest.fn((k: string, v: number) => {
        store.set(k, v);
        return Promise.resolve();
      }),
    };
    guard = new RouteIpRateLimitGuard(new Reflector(), cache as never);
  });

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

  it('counts each IP separately', async () => {
    await exhaust(googleFrom('1.1.1.1'), 30);
    await expect(guard.canActivate(googleFrom('2.2.2.2'))).resolves.toBe(true);
  });

  it("gives each route its own counter: exhausting one leaves the other's budget alone", async () => {
    await exhaust(googleFrom('1.1.1.1'), 30);
    await expect(guard.canActivate(statusFrom('1.1.1.1'))).resolves.toBe(true);
    expect([...store.keys()].sort()).toEqual([
      expect.stringMatching(/^ratelimit:ip:google:1\.1\.1\.1:\d+$/),
      expect.stringMatching(/^ratelimit:ip:status:1\.1\.1\.1:\d+$/),
    ]);
  });

  it("never touches signup's IpRateLimitGuard budget", async () => {
    await exhaust(googleFrom('1.1.1.1'), 30);

    // IpRateLimitGuard counts atomically in Redis; back its fake with the same store.
    const signupRedis = {
      eval: jest.fn((_script: string, _n: number, key: string) => {
        const next = (store.get(key) ?? 0) + 1;
        store.set(key, next);
        return Promise.resolve(next);
      }),
    };
    const signupGuard = new IpRateLimitGuard(signupRedis as never);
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
