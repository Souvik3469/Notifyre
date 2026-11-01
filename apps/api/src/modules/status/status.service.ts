import { Injectable } from '@nestjs/common';
import { InjectRedis } from '@nestjs-modules/ioredis';
import type Redis from 'ioredis';
import { prisma } from '@notifyre/database';
import { BUILD_INFO, uptimeSeconds } from '../../common/build-info';

export interface CheckResult {
  status: 'up' | 'down';
  latencyMs: number | null;
}

@Injectable()
export class StatusService {
  constructor(@InjectRedis() private readonly redis: Redis) {}

  async check() {
    const [database, redis] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
    ]);

    const allUp = database.status === 'up' && redis.status === 'up';

    return {
      status: allUp ? 'operational' : 'degraded',
      checks: { database, redis },
      build: { ...BUILD_INFO, uptimeSeconds: uptimeSeconds() },
      timestamp: new Date().toISOString(),
    };
  }

  private async checkDatabase(): Promise<CheckResult> {
    const start = Date.now();
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: 'up', latencyMs: Date.now() - start };
    } catch {
      return { status: 'down', latencyMs: null };
    }
  }

  private async checkRedis(): Promise<CheckResult> {
    const start = Date.now();
    try {
      await this.redis.ping();
      return { status: 'up', latencyMs: Date.now() - start };
    } catch {
      return { status: 'down', latencyMs: null };
    }
  }
}
