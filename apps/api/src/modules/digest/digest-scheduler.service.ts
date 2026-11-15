import { createHash } from 'node:crypto';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { prisma } from '@notifyre/database';
import {
  QUEUE_NAMES,
  JOB_NAMES,
  ChannelType,
  type ProcessDigestJobPayload,
} from '@notifyre/types';

// Defaults to the 5-minute interval from system-design.md; override low (e.g. 15s) for a demo.
export const DIGEST_INTERVAL_MS =
  Number(process.env.DIGEST_INTERVAL_SECONDS ?? 300) * 1000;

/**
 * Schedules digest processing from events, not a timer. This used to be an `@Interval` that
 * queried Postgres every 300s whether or not anything was pending — exactly Neon's 5-minute
 * scale-to-zero threshold, so the database never suspended and the free plan's 100 CU-hours
 * ran out mid-month (see decision-log.md's 2026-11-15 entry). Now nothing touches Postgres
 * while the product is idle.
 *
 * Each (group, window) pair gets one delayed job that fires at the end of its window. The
 * window index is part of the job ID, so repeat schedules inside a window collapse into one
 * job, and an item that arrives while a window's job is already running lands in the next
 * window's job rather than being dropped by BullMQ's duplicate-ID check.
 */
@Injectable()
export class DigestSchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DigestSchedulerService.name);

  constructor(
    @InjectQueue(QUEUE_NAMES.DIGEST) private readonly digestQueue: Queue,
  ) {}

  async schedule(
    group: ProcessDigestJobPayload,
    nowMs: number = Date.now(),
  ): Promise<void> {
    const windowIndex = Math.floor(nowMs / DIGEST_INTERVAL_MS);
    const windowEndMs = (windowIndex + 1) * DIGEST_INTERVAL_MS;

    await this.digestQueue.add(JOB_NAMES.PROCESS_DIGEST, group, {
      jobId: digestJobId(group, windowIndex),
      delay: windowEndMs - nowMs,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 5000 },
    });
  }

  /**
   * One sweep per boot picks up items with no job behind them: rows left over from the old
   * interval scheduler, and any group whose digest job failed for good. A failure is logged,
   * not rethrown — a database that is down at boot (e.g. an exhausted quota) must not stop
   * the API from starting.
   */
  async onApplicationBootstrap(): Promise<void> {
    try {
      const groups = await prisma.pendingDigestItem.groupBy({
        by: ['projectId', 'userId', 'notificationType', 'channel'],
        where: { processedAt: null },
      });

      for (const group of groups) {
        await this.schedule({
          projectId: group.projectId,
          userId: group.userId,
          notificationType: group.notificationType,
          channel: group.channel as ChannelType,
        });
      }

      if (groups.length > 0) {
        this.logger.log(
          `Boot sweep: scheduled ${groups.length} digest group(s) with pending items`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Boot sweep for pending digest items failed: ${(error as Error).message}`,
      );
    }
  }
}

// BullMQ rejects custom job IDs containing ':', and userId/notificationType are caller-supplied
// strings, so the group is hashed rather than embedded.
function digestJobId(
  group: ProcessDigestJobPayload,
  windowIndex: number,
): string {
  const groupHash = createHash('sha256')
    .update(
      JSON.stringify([
        group.projectId,
        group.userId,
        group.notificationType,
        group.channel,
      ]),
    )
    .digest('hex')
    .slice(0, 32);
  return `digest-${groupHash}-${windowIndex}`;
}
