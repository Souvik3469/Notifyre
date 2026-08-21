import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { InjectRedis } from '@nestjs-modules/ioredis';
import type Redis from 'ioredis';
import type { Request } from 'express';
import { prisma } from '@notifyre/database';
import { UnauthorizedError } from '../errors';

const SESSION_COOKIE_NAME = 'notifyre_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days, sliding

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@InjectRedis() private readonly redis: Redis) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = request.signedCookies?.[SESSION_COOKIE_NAME];

    if (!token) throw new UnauthorizedError('Not logged in');

    const userId = await this.redis.get(`session:${token}`);
    if (!userId) throw new UnauthorizedError('Session expired or invalid');

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedError('Session expired or invalid');

    await this.redis.expire(`session:${token}`, SESSION_TTL_SECONDS);
    (request as Request & { user: unknown }).user = user;

    return true;
  }
}

export function activeProjectKey(token: string): string {
  return `session:${token}:project`;
}

export { SESSION_COOKIE_NAME, SESSION_TTL_SECONDS };
