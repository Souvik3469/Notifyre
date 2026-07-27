import { Injectable } from '@nestjs/common';
import { prisma } from '@notifyre/database';
import type { DeliveryStatus, ChannelType } from '@notifyre/types';

interface LogDeliveryParams {
  notificationId: string;
  projectId: string;
  channel: ChannelType;
  status: DeliveryStatus;
  provider?: string;
  providerMsgId?: string;
  errorCode?: string;
  errorMessage?: string;
  attempt?: number;
  durationMs?: number;
}

@Injectable()
export class DeliveryService {
  async log(params: LogDeliveryParams) {
    await prisma.deliveryLog.create({
      data: {
        notificationId: params.notificationId,
        projectId: params.projectId,
        channel: params.channel,
        status: params.status,
        provider: params.provider ?? null,
        providerMsgId: params.providerMsgId ?? null,
        errorCode: params.errorCode ?? null,
        errorMessage: params.errorMessage ?? null,
        attempt: params.attempt ?? 1,
        durationMs: params.durationMs ?? null,
      },
    });
  }

  async updateNotificationStatus(notificationId: string, status: string) {
    await prisma.notification.update({
      where: { id: notificationId },
      data: { status },
    });
  }

  async resolveNotificationStatus(notificationId: string) {
    const logs = await prisma.deliveryLog.findMany({
      where: { notificationId },
      orderBy: { createdAt: 'desc' },
      // Get latest log per channel
      distinct: ['channel'],
    });

    if (logs.length === 0) return;

    const allDelivered = logs.every((l) => l.status === 'DELIVERED');
    const allFailed = logs.every((l) => l.status === 'FAILED');
    const someDelivered = logs.some((l) => l.status === 'DELIVERED');

    let finalStatus = 'SENDING';
    if (allDelivered) finalStatus = 'DELIVERED';
    else if (allFailed) finalStatus = 'FAILED';
    else if (someDelivered) finalStatus = 'PARTIALLY_DELIVERED';

    await this.updateNotificationStatus(notificationId, finalStatus);
  }
}
