import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { prisma } from '@notifyre/database';
import {
  QUEUE_NAMES,
  JOB_NAMES,
  ChannelType,
  type ProcessDigestJobPayload,
} from '@notifyre/types';

// Not read via ConfigService — @Interval()'s argument is evaluated when this class is
// defined, before Nest's DI container exists, so it can only read process.env directly.
// Defaults to the 5-minute interval from system-design.md; override low (e.g. 15s) for a demo.
export const DIGEST_INTERVAL_MS =
  Number(process.env.DIGEST_INTERVAL_SECONDS ?? 300) * 1000;

@Injectable()
export class DigestSchedulerService {
  private readonly logger = new Logger(DigestSchedulerService.name);

  constructor(
    @InjectQueue(QUEUE_NAMES.DIGEST) private readonly digestQueue: Queue,
  ) {}

  @Interval(DIGEST_INTERVAL_MS)
  async handleTick(): Promise<void> {
    const groups = await prisma.pendingDigestItem.groupBy({
      by: ['projectId', 'userId', 'notificationType', 'channel'],
      where: { processedAt: null },
    });

    if (groups.length === 0) return;

    this.logger.log(
      `Digest tick: ${groups.length} group(s) with pending items`,
    );

    for (const group of groups) {
      const payload: ProcessDigestJobPayload = {
        projectId: group.projectId,
        userId: group.userId,
        notificationType: group.notificationType,
        channel: group.channel as ChannelType,
      };

      await this.digestQueue.add(JOB_NAMES.PROCESS_DIGEST, payload, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 5000 },
      });
    }
  }
}
