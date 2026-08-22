import { Injectable, Inject } from '@nestjs/common';
import { InjectRedis } from '@nestjs-modules/ioredis';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import type Redis from 'ioredis';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { prisma, type User } from '@notifyre/database';
import {
  DuplicateError,
  ForbiddenError,
  InvalidCredentialsError,
  UnauthorizedError,
} from '../../common/errors';
import {
  authFailureCacheKey,
  AUTH_RATE_LIMIT_WINDOW_MS,
} from '../../common/guards/auth-rate-limit.guard';
import {
  SESSION_TTL_SECONDS,
  activeProjectKey,
} from '../../common/guards/session.guard';
import type { SignupDto } from './dto/signup.dto';
import type { LoginDto } from './dto/login.dto';

const BCRYPT_ROUNDS = 12;

function toPublicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    emailVerified: user.emailVerified,
  };
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRedis() private readonly redis: Redis,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  async signup(dto: SignupDto) {
    const existing = await prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing)
      throw new DuplicateError('An account with this email already exists');

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const user = await prisma.user.create({
      data: { email: dto.email, name: dto.name, passwordHash },
    });

    const token = await this.createSession(user.id);
    return { token, user: toPublicUser(user) };
  }

  async login(dto: LoginDto, ip: string) {
    const user = await prisma.user.findUnique({ where: { email: dto.email } });
    const passwordMatches = user
      ? await bcrypt.compare(dto.password, user.passwordHash)
      : false;

    if (!user || !passwordMatches) {
      await this.recordFailedAttempt(ip);
      throw new InvalidCredentialsError();
    }

    await this.cache.del(authFailureCacheKey(ip));
    const token = await this.createSession(user.id);
    return { token, user: toPublicUser(user) };
  }

  async logout(token: string): Promise<void> {
    await this.redis.del(`session:${token}`, activeProjectKey(token));
  }

  async listProjects(user: User) {
    return prisma.project.findMany({
      where: { ownerId: user.id },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, mode: true },
    });
  }

  async me(user: User, token: string | undefined) {
    // SessionGuard already rejects a request with no valid cookie before this ever runs — this
    // check only exists so TypeScript can see the case is handled, not because it's reachable.
    if (!token) throw new UnauthorizedError('Not logged in');

    const projects = await this.listProjects(user);
    const activeId = await this.redis.get(activeProjectKey(token));
    const project =
      (activeId && projects.find((p) => p.id === activeId)) ||
      projects[0] ||
      null;
    return { user: toPublicUser(user), project, projects };
  }

  async switchProject(
    user: User,
    token: string | undefined,
    projectId: string,
  ) {
    if (!token) throw new UnauthorizedError('Not logged in');

    const project = await prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project || project.ownerId !== user.id) {
      throw new ForbiddenError("You don't have access to that project");
    }
    await this.redis.set(
      activeProjectKey(token),
      projectId,
      'EX',
      SESSION_TTL_SECONDS,
    );
    return this.me(user, token);
  }

  private async recordFailedAttempt(ip: string): Promise<void> {
    const key = authFailureCacheKey(ip);
    const current = (await this.cache.get<number>(key)) ?? 0;
    await this.cache.set(key, current + 1, AUTH_RATE_LIMIT_WINDOW_MS);
  }

  private async createSession(userId: string): Promise<string> {
    const token = randomBytes(32).toString('hex');
    await this.redis.set(`session:${token}`, userId, 'EX', SESSION_TTL_SECONDS);
    return token;
  }
}
