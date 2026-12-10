import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import type { Notification, Project } from '@notifyre/database';
import { prisma, Prisma } from '@notifyre/database';
import {
  QUEUE_NAMES,
  JOB_NAMES,
  type SendNotificationJobPayload,
} from '@notifyre/types';
import { NotFoundError, UnprocessableError } from '../../common/errors';
import { isUniqueViolation } from '../../common/prisma-errors';
import type { SendNotificationDto } from './dto/send-notification.dto';

const DEDUP_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const DUPLICATE_SELECT = {
  id: true,
  status: true,
  channelsResolved: true,
  scheduledAt: true,
} as const;

function toDuplicateResponse(n: {
  id: string;
  status: string;
  channelsResolved: string[];
  scheduledAt: Date | null;
}) {
  return {
    notificationId: n.id,
    status: n.status.toLowerCase(),
    channels: n.channelsResolved,
    duplicate: true,
    scheduledAt: n.scheduledAt?.toISOString() ?? null,
  };
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectQueue(QUEUE_NAMES.NOTIFICATION)
    private readonly notificationQueue: Queue,
    @Inject(CACHE_MANAGER)
    private readonly cache: Cache,
  ) {}

  async send(project: Project, dto: SendNotificationDto) {
    // 1. Deduplication fast path. The Redis entry only saves a database round trip;
    // it is not what makes dedup correct. Two identical requests can both miss it,
    // and it expires after 24h while the row stays forever. The unique index on
    // (projectId, idempotencyKey) is the real guard: see the catch around step 4.
    const dedupKey = `nfy:dedup:${project.id}:${dto.idempotencyKey}`;
    const existing = await this.cache.get<string>(dedupKey);

    if (existing) {
      const existingNotification = await prisma.notification.findUnique({
        where: { id: existing },
        select: DUPLICATE_SELECT,
      });
      if (existingNotification)
        return toDuplicateResponse(existingNotification);
    }

    // 2. Validate template exists if provided
    if (dto.templateId) {
      const template = await prisma.template.findFirst({
        where: { id: dto.templateId, projectId: project.id },
      });
      if (!template) throw new UnprocessableError('Template not found');
    }

    // 3. Resolve scheduling — a past or omitted scheduledAt means send immediately (delay 0);
    // BullMQ's own `delay` option is what actually holds the job back from processing.
    const scheduledAt = dto.scheduledAt ? new Date(dto.scheduledAt) : null;
    const delayMs = scheduledAt
      ? Math.max(0, scheduledAt.getTime() - Date.now())
      : 0;

    // 4. Create notification record. If the unique index refuses it, this key was
    // already used: either a concurrent identical request created the row first, or
    // the cache entry expired. Either way, answer with the original, exactly as the
    // fast path does. Only the request that created the row goes on to enqueue, so
    // a key can never be delivered twice.
    let notification: Notification;
    try {
      notification = await prisma.notification.create({
        data: {
          projectId: project.id,
          userId: dto.userId,
          type: dto.type,
          templateId: dto.templateId ?? null,
          idempotencyKey: dto.idempotencyKey,
          data: dto.data as Prisma.InputJsonValue,
          channelsResolved: dto.channels ?? project.defaultChannels,
          status: 'QUEUED',
          scheduledAt,
        },
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      return this.existingForKey(project.id, dto.idempotencyKey, dedupKey);
    }

    // 5. Set dedup key
    await this.cache.set(dedupKey, notification.id, DEDUP_TTL_MS);

    // 6. Enqueue job
    const jobPayload: SendNotificationJobPayload = {
      notificationId: notification.id,
      projectId: project.id,
      userId: dto.userId,
      type: dto.type,
      data: dto.data,
      templateId: dto.templateId,
      channelsOverride: dto.channels,
    };

    await this.notificationQueue.add(JOB_NAMES.SEND_NOTIFICATION, jobPayload, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 5000 },
      delay: delayMs,
    });

    this.logger.log(
      scheduledAt
        ? `Notification ${notification.id} scheduled for ${scheduledAt.toISOString()} for user ${dto.userId}`
        : `Notification ${notification.id} queued for user ${dto.userId}`,
    );

    return {
      notificationId: notification.id,
      status: 'queued',
      channels: notification.channelsResolved,
      duplicate: false,
      scheduledAt: scheduledAt ? scheduledAt.toISOString() : null,
    };
  }

  private async existingForKey(
    projectId: string,
    idempotencyKey: string,
    dedupKey: string,
  ) {
    const original = await prisma.notification.findUnique({
      where: { projectId_idempotencyKey: { projectId, idempotencyKey } },
      select: DUPLICATE_SELECT,
    });
    // The index just refused a row for this key, so it exists. Being deleted in the
    // instant between the two queries is the only way to land here.
    if (!original) {
      throw new Error(
        `Unique violation on idempotency key ${idempotencyKey}, but no row found`,
      );
    }
    // Refill the fast path so the next replay skips the failed insert.
    await this.cache.set(dedupKey, original.id, DEDUP_TTL_MS);
    return toDuplicateResponse(original);
  }

  async findAll(
    projectId: string,
    query: {
      userId?: string;
      type?: string;
      status?: string;
      limit?: number;
      cursor?: string;
    },
  ) {
    const limit = Math.min(query.limit ?? 50, 100);

    const notifications = await prisma.notification.findMany({
      where: {
        projectId,
        ...(query.userId ? { userId: query.userId } : {}),
        ...(query.type ? { type: query.type } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.cursor ? { createdAt: { lt: new Date(query.cursor) } } : {}),
      },
      select: {
        id: true,
        userId: true,
        type: true,
        status: true,
        channelsResolved: true,
        createdAt: true,
        scheduledAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
    });

    const hasMore = notifications.length > limit;
    const page = hasMore ? notifications.slice(0, limit) : notifications;
    const nextCursor = hasMore
      ? page[page.length - 1]?.createdAt.toISOString()
      : null;

    const data = page.map((n) => ({
      id: n.id,
      userId: n.userId,
      type: n.type,
      status: n.status.toLowerCase(),
      channels: n.channelsResolved,
      createdAt: n.createdAt,
      scheduledAt: n.scheduledAt?.toISOString() ?? null,
    }));

    return {
      data,
      pagination: { cursor: nextCursor, hasMore },
    };
  }

  async findOne(projectId: string, notificationId: string) {
    const notification = await prisma.notification.findFirst({
      where: { id: notificationId, projectId },
      include: {
        deliveryLogs: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!notification) throw new NotFoundError('Notification');

    return {
      id: notification.id,
      userId: notification.userId,
      type: notification.type,
      templateId: notification.templateId,
      status: notification.status.toLowerCase(),
      channels: notification.channelsResolved,
      data: notification.data,
      createdAt: notification.createdAt,
      scheduledAt: notification.scheduledAt?.toISOString() ?? null,
      deliveryTimeline: notification.deliveryLogs.map((log) => ({
        channel: log.channel,
        status: log.status.toLowerCase(),
        provider: log.provider,
        providerMsgId: log.providerMsgId,
        durationMs: log.durationMs,
        attempt: log.attempt,
        errorCode: log.errorCode,
        errorMessage: log.errorMessage,
        timestamp: log.createdAt,
      })),
    };
  }
}
