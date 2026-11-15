import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { WORKER_OPTIONS } from './worker-tuning';
import { WorkerCircuitBreaker } from './worker-circuit-breaker';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { prisma, Prisma } from '@notifyre/database';
import {
  QUEUE_NAMES,
  NotificationStatus,
  DeliveryStatus,
  ChannelType,
  type SendNotificationJobPayload,
} from '@notifyre/types';
import { RoutingService } from '../modules/routing/routing.service';
import { DeliveryService } from '../modules/delivery/delivery.service';
import { ProviderFactory } from '../providers/provider.factory';
import { DigestSchedulerService } from '../modules/digest/digest-scheduler.service';

@Processor(QUEUE_NAMES.NOTIFICATION, WORKER_OPTIONS)
export class NotificationWorker extends WorkerHost {
  private readonly logger = new Logger(NotificationWorker.name);
  private readonly circuitBreaker = new WorkerCircuitBreaker(
    QUEUE_NAMES.NOTIFICATION,
  );

  constructor(
    private readonly routingService: RoutingService,
    private readonly deliveryService: DeliveryService,
    private readonly providerFactory: ProviderFactory,
    private readonly digestScheduler: DigestSchedulerService,
  ) {
    super();
  }

  async process(job: Job<SendNotificationJobPayload>) {
    const { notificationId, projectId, userId, type, data, channelsOverride } =
      job.data;

    this.logger.log(
      `Processing notification ${notificationId} attempt ${job.attemptsMade + 1}`,
    );

    // Load full notification + project for defaults
    const notification = await prisma.notification.findUnique({
      where: { id: notificationId },
      include: { project: true, template: true },
    });

    if (!notification) {
      this.logger.warn(`Notification ${notificationId} not found, skipping`);
      return;
    }

    // Resolve channels via routing service — split between channels to send now
    // and channels deferred to a later digest batch.
    const { immediate, digest } = await this.routingService.resolve(
      projectId,
      userId,
      type,
      notification.project.defaultChannels,
      channelsOverride,
    );

    if (immediate.length === 0 && digest.length === 0) {
      this.logger.warn(
        `No channels resolved for notification ${notificationId}`,
      );
      await this.deliveryService.updateNotificationStatus(
        notificationId,
        NotificationStatus.FAILED,
      );
      return;
    }

    // channelsResolved reflects every channel this notification resolved to, immediate
    // or digest — both are legitimate outcomes, just on different timelines.
    await prisma.notification.update({
      where: { id: notificationId },
      data: { channelsResolved: [...immediate, ...digest] },
    });

    if (digest.length > 0) {
      await prisma.pendingDigestItem.createMany({
        data: digest.map((channel) => ({
          projectId,
          userId,
          notificationType: type,
          channel,
          notificationId,
          data: data as Prisma.InputJsonValue,
        })),
      });
      // Scheduled after the rows commit, so the digest job can never run before they exist.
      for (const channel of digest) {
        await this.digestScheduler.schedule({
          projectId,
          userId,
          notificationType: type,
          channel,
        });
      }
      this.logger.log(
        `Deferred ${digest.length} channel(s) to digest for notification ${notificationId}`,
      );
    }

    // Fully deferred to digest — nothing to send right now. Leave status as QUEUED
    // (set at creation time): not a failure, just not actively delivering yet. The
    // eventual digest summary is tracked as its own, separate Notification.
    if (immediate.length === 0) return;

    await this.deliveryService.updateNotificationStatus(
      notificationId,
      NotificationStatus.SENDING,
    );

    // Send to each immediate channel in parallel
    await Promise.allSettled(
      immediate.map((channel) =>
        this.sendToChannel({
          channel,
          notificationId,
          projectId,
          userId,
          type,
          data,
          template: notification.template,
          projectMode: notification.project.mode,
          attempt: job.attemptsMade + 1,
        }),
      ),
    );

    // Resolve final notification status from delivery logs
    await this.deliveryService.resolveNotificationStatus(notificationId);
  }

  private async sendToChannel(params: {
    channel: ChannelType;
    notificationId: string;
    projectId: string;
    userId: string;
    type: string;
    data: Record<string, unknown>;
    template: {
      inappTitle: string | null;
      inappBody: string | null;
      inappActionUrl: string | null;
      emailSubject: string | null;
      emailHtml: string | null;
      emailText: string | null;
    } | null;
    projectMode: string;
    attempt: number;
  }) {
    const { channel, notificationId, projectId, attempt } = params;
    const provider = this.providerFactory.getProvider(channel);
    const startTime = Date.now();

    await this.deliveryService.log({
      notificationId,
      projectId,
      channel,
      status: DeliveryStatus.SENDING,
      provider: provider.name,
      attempt,
    });

    try {
      const result = await provider.send(params);
      await this.deliveryService.log({
        notificationId,
        projectId,
        channel,
        status: DeliveryStatus.DELIVERED,
        provider: provider.name,
        providerMsgId: result.messageId,
        attempt,
        durationMs: Date.now() - startTime,
      });
    } catch (error) {
      const err = error as Error;
      this.logger.error(
        `Channel ${channel} failed for ${notificationId}: ${err.message}`,
      );
      await this.deliveryService.log({
        notificationId,
        projectId,
        channel,
        status: DeliveryStatus.FAILED,
        provider: provider.name,
        errorMessage: err.message,
        attempt,
        durationMs: Date.now() - startTime,
      });
    }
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
