import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { WORKER_OPTIONS } from './worker-tuning';
import { WorkerCircuitBreaker } from './worker-circuit-breaker';
import { Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Job, Queue } from 'bullmq';
import { prisma, Prisma } from '@notifyre/database';
import {
  QUEUE_NAMES,
  JOB_NAMES,
  type ProcessDigestJobPayload,
  type SendNotificationJobPayload,
} from '@notifyre/types';

@Processor(QUEUE_NAMES.DIGEST, WORKER_OPTIONS)
export class DigestWorker extends WorkerHost {
  private readonly logger = new Logger(DigestWorker.name);
  private readonly circuitBreaker = new WorkerCircuitBreaker(
    QUEUE_NAMES.DIGEST,
  );

  constructor(
    @InjectQueue(QUEUE_NAMES.NOTIFICATION)
    private readonly notificationQueue: Queue,
  ) {
    super();
  }

  async process(job: Job<ProcessDigestJobPayload>): Promise<void> {
    const { projectId, userId, notificationType, channel } = job.data;

    const items = await prisma.pendingDigestItem.findMany({
      where: {
        projectId,
        userId,
        notificationType,
        channel,
        processedAt: null,
      },
      orderBy: { createdAt: 'asc' },
    });

    if (items.length === 0) return;

    const count = items.length;
    const firstItemData = items[0]?.data as Record<string, unknown>;
    const summaryData = this.buildSummaryData(
      channel,
      notificationType,
      count,
      firstItemData,
    );

    const notification = await prisma.notification.create({
      data: {
        projectId,
        userId,
        type: notificationType,
        idempotencyKey: `digest:${projectId}:${userId}:${notificationType}:${channel}:${Date.now()}`,
        data: summaryData as Prisma.InputJsonValue,
        channelsResolved: [channel],
        status: 'QUEUED',
      },
    });

    const jobPayload: SendNotificationJobPayload = {
      notificationId: notification.id,
      projectId,
      userId,
      type: notificationType,
      data: summaryData,
      channelsOverride: [channel],
    };

    await this.notificationQueue.add(JOB_NAMES.SEND_NOTIFICATION, jobPayload, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 5000 },
    });

    await prisma.pendingDigestItem.updateMany({
      where: { id: { in: items.map((item) => item.id) } },
      data: { processedAt: new Date() },
    });

    this.logger.log(
      `Digest summary ${notification.id} created from ${count} item(s) for user ${userId}, channel ${channel}`,
    );
  }

  // Generic, honest aggregation — there's no per-notification-type "digest template"
  // concept, so this doesn't try to render the batched items' individual content, only
  // how many of them there were. firstItemData is only used to recover the recipient
  // email address for the email channel (same user, same address across the batch).
  private buildSummaryData(
    channel: string,
    notificationType: string,
    count: number,
    firstItemData: Record<string, unknown>,
  ): Record<string, unknown> {
    const label = `${count} new ${notificationType} update${count === 1 ? '' : 's'}`;
    const body = `You have ${count} new ${notificationType} update${count === 1 ? '' : 's'} since your last digest.`;

    if (channel === 'email') {
      return {
        email: firstItemData['email'],
        emailSubject: label,
        emailHtml: `<p>${body}</p>`,
      };
    }

    return {
      inappTitle: label,
      inappBody: body,
    };
  }

  /**
   * Bounds retries when Redis keeps rejecting commands. BullMQ retries a non-connection error
   * (e.g. a quota `ReplyError`) with no delay at all, which spun at ~768 errors/second in a real
   * incident — see worker-circuit-breaker.ts and decision-log.md's 2026-09-20 entry.
   */
  @OnWorkerEvent('error')
  onWorkerError(error: Error): void {
    this.circuitBreaker.recordError(error, this.worker);
  }

  onModuleDestroy(): void {
    this.circuitBreaker.dispose();
  }
}
