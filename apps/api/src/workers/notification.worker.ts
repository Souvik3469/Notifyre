import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { prisma } from '@notifyre/database';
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

@Processor(QUEUE_NAMES.NOTIFICATION)
export class NotificationWorker extends WorkerHost {
  private readonly logger = new Logger(NotificationWorker.name);

  constructor(
    private readonly routingService: RoutingService,
    private readonly deliveryService: DeliveryService,
    private readonly providerFactory: ProviderFactory,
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

    await this.deliveryService.updateNotificationStatus(
      notificationId,
      NotificationStatus.SENDING,
    );

    // Resolve channels via routing service
    const channels = await this.routingService.resolve(
      projectId,
      userId,
      type,
      notification.project.defaultChannels,
      channelsOverride,
    );

    if (channels.length === 0) {
      this.logger.warn(
        `No channels resolved for notification ${notificationId}`,
      );
      await this.deliveryService.updateNotificationStatus(
        notificationId,
        NotificationStatus.FAILED,
      );
      return;
    }

    // Update channelsResolved on the notification record
    await prisma.notification.update({
      where: { id: notificationId },
      data: { channelsResolved: channels },
    });

    // Send to each channel in parallel
    await Promise.allSettled(
      channels.map((channel) =>
        this.sendToChannel({
          channel,
          notificationId,
          projectId,
          userId,
          type,
          data,
          template: notification.template,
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
}
