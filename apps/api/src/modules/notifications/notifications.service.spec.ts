import type { Project } from '@notifyre/database';
import { prisma } from '@notifyre/database';
import { NotificationsService } from './notifications.service';
import { NotFoundError, UnprocessableError } from '../../common/errors';
import type { SendNotificationDto } from './dto/send-notification.dto';

jest.mock('@notifyre/database', () => ({
  prisma: {
    notification: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
    },
    template: { findFirst: jest.fn() },
  },
  Prisma: {},
}));

const project: Project = {
  id: 'proj_1',
  name: 'Test Project',
  ownerId: 'user_1',
  mode: 'test',
  defaultChannels: ['inapp'],
  createdAt: new Date(),
  updatedAt: new Date(),
};

function makeDto(
  overrides: Partial<SendNotificationDto> = {},
): SendNotificationDto {
  return {
    userId: 'usr_1',
    type: 'order.shipped',
    idempotencyKey: 'key-1',
    data: {},
    ...overrides,
  };
}

describe('NotificationsService', () => {
  let queue: { add: jest.Mock };
  let cache: { get: jest.Mock; set: jest.Mock };
  let service: NotificationsService;

  beforeEach(() => {
    jest.clearAllMocks();
    queue = { add: jest.fn().mockResolvedValue(undefined) };
    cache = {
      get: jest.fn().mockResolvedValue(undefined),
      set: jest.fn().mockResolvedValue(undefined),
    };
    service = new NotificationsService(queue as never, cache as never);
  });

  describe('send', () => {
    it('creates a notification, enqueues a job, and returns the fresh-send shape', async () => {
      (prisma.notification.create as jest.Mock).mockResolvedValue({
        id: 'notif_1',
        channelsResolved: ['inapp'],
      });

      const result = await service.send(project, makeDto());

      expect(result).toEqual({
        notificationId: 'notif_1',
        status: 'queued',
        channels: ['inapp'],
        duplicate: false,
        scheduledAt: null,
      });
      expect(queue.add).toHaveBeenCalledTimes(1);
      expect(queue.add).toHaveBeenCalledWith(
        expect.any(String),
        expect.anything(),
        expect.objectContaining({ delay: 0 }),
      );
      expect(cache.set).toHaveBeenCalledWith(
        'nfy:dedup:proj_1:key-1',
        'notif_1',
        24 * 60 * 60 * 1000,
      );
    });

    it('computes a BullMQ delay from a future scheduledAt and persists it on the row', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2024-01-01T00:00:00.000Z'));
      (prisma.notification.create as jest.Mock).mockResolvedValue({
        id: 'notif_1',
        channelsResolved: ['inapp'],
      });

      const result = await service.send(
        project,
        makeDto({ scheduledAt: '2024-01-01T00:05:00.000Z' }),
      );

      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            scheduledAt: new Date('2024-01-01T00:05:00.000Z'),
          }),
        }),
      );
      expect(queue.add).toHaveBeenCalledWith(
        expect.any(String),
        expect.anything(),
        expect.objectContaining({ delay: 5 * 60 * 1000 }),
      );
      expect(result.scheduledAt).toBe('2024-01-01T00:05:00.000Z');

      jest.useRealTimers();
    });

    it('treats a scheduledAt already in the past as immediate (delay 0), not an error', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2024-01-01T00:05:00.000Z'));
      (prisma.notification.create as jest.Mock).mockResolvedValue({
        id: 'notif_1',
        channelsResolved: ['inapp'],
      });

      const result = await service.send(
        project,
        makeDto({ scheduledAt: '2024-01-01T00:00:00.000Z' }),
      );

      expect(queue.add).toHaveBeenCalledWith(
        expect.any(String),
        expect.anything(),
        expect.objectContaining({ delay: 0 }),
      );
      // Still reports the requested time — just resolved to immediate delivery, not nulled out.
      expect(result.scheduledAt).toBe('2024-01-01T00:00:00.000Z');

      jest.useRealTimers();
    });

    it('falls back to project.defaultChannels when no channels override is given', async () => {
      (prisma.notification.create as jest.Mock).mockResolvedValue({
        id: 'notif_1',
        channelsResolved: ['inapp'],
      });

      await service.send(project, makeDto());

      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ channelsResolved: ['inapp'] }),
        }),
      );
    });

    it('returns the ORIGINAL notification on a duplicate idempotencyKey, in the same shape as a fresh send', async () => {
      cache.get.mockResolvedValue('notif_original');
      (prisma.notification.findUnique as jest.Mock).mockResolvedValue({
        id: 'notif_original',
        status: 'DELIVERED',
        channelsResolved: ['email', 'inapp'],
        scheduledAt: null,
      });

      const result = await service.send(project, makeDto());

      expect(result).toEqual({
        notificationId: 'notif_original',
        status: 'delivered',
        channels: ['email', 'inapp'],
        duplicate: true,
        scheduledAt: null,
      });
      expect(prisma.notification.create).not.toHaveBeenCalled();
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('does not treat a stale dedup cache entry (row since deleted) as a duplicate', async () => {
      cache.get.mockResolvedValue('notif_gone');
      (prisma.notification.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.notification.create as jest.Mock).mockResolvedValue({
        id: 'notif_new',
        channelsResolved: ['inapp'],
      });

      const result = await service.send(project, makeDto());

      expect(result.duplicate).toBe(false);
      expect(prisma.notification.create).toHaveBeenCalled();
    });

    // The cache is a fast path, not the lock. Two identical sends can both miss it, and
    // it expires after 24h while the row lives forever. In both cases the unique index
    // refuses the insert, and the caller must get the original, not a 500.
    it('returns the original when the unique index refuses the insert (lost race or expired cache)', async () => {
      (prisma.notification.create as jest.Mock).mockRejectedValue(
        Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
      );
      (prisma.notification.findUnique as jest.Mock).mockResolvedValue({
        id: 'notif_original',
        status: 'QUEUED',
        channelsResolved: ['inapp'],
        scheduledAt: null,
      });

      const result = await service.send(project, makeDto());

      expect(result).toEqual({
        notificationId: 'notif_original',
        status: 'queued',
        channels: ['inapp'],
        duplicate: true,
        scheduledAt: null,
      });
      expect(prisma.notification.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            projectId_idempotencyKey: {
              projectId: 'proj_1',
              idempotencyKey: 'key-1',
            },
          },
        }),
      );
      // Only the request that created the row may enqueue, or the key sends twice.
      expect(queue.add).not.toHaveBeenCalled();
      // The fast path is refilled so the next replay skips the failed insert.
      expect(cache.set).toHaveBeenCalledWith(
        'nfy:dedup:proj_1:key-1',
        'notif_original',
        24 * 60 * 60 * 1000,
      );
    });

    it('rethrows a create failure that is not a unique violation, without enqueuing', async () => {
      (prisma.notification.create as jest.Mock).mockRejectedValue(
        new Error('db down'),
      );

      await expect(service.send(project, makeDto())).rejects.toThrow('db down');
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('throws UnprocessableError when templateId does not exist for this project', async () => {
      (prisma.template.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        service.send(project, makeDto({ templateId: 'tmpl_missing' })),
      ).rejects.toThrow(UnprocessableError);
      expect(prisma.notification.create).not.toHaveBeenCalled();
    });

    it('proceeds when the referenced template exists for this project', async () => {
      (prisma.template.findFirst as jest.Mock).mockResolvedValue({
        id: 'tmpl_1',
      });
      (prisma.notification.create as jest.Mock).mockResolvedValue({
        id: 'notif_1',
        channelsResolved: ['inapp'],
      });

      await expect(
        service.send(project, makeDto({ templateId: 'tmpl_1' })),
      ).resolves.toMatchObject({ duplicate: false });
    });
  });

  describe('findAll', () => {
    it('normalizes status to lowercase and channelsResolved to channels', async () => {
      (prisma.notification.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'notif_1',
          userId: 'usr_1',
          type: 'order.shipped',
          status: 'DELIVERED',
          channelsResolved: ['email'],
          createdAt: new Date('2024-01-01'),
          scheduledAt: null,
        },
      ]);

      const result = await service.findAll('proj_1', {});

      expect(result.data[0]).toEqual({
        id: 'notif_1',
        userId: 'usr_1',
        type: 'order.shipped',
        status: 'delivered',
        channels: ['email'],
        createdAt: new Date('2024-01-01'),
        scheduledAt: null,
      });
    });

    it('reports hasMore and strips the lookahead row when over the limit', async () => {
      const rows = Array.from({ length: 3 }, (_, i) => ({
        id: `notif_${i}`,
        userId: 'usr_1',
        type: 't',
        status: 'QUEUED',
        channelsResolved: [],
        createdAt: new Date(2024, 0, i + 1),
      }));
      (prisma.notification.findMany as jest.Mock).mockResolvedValue(rows);

      const result = await service.findAll('proj_1', { limit: 2 });

      expect(result.data).toHaveLength(2);
      expect(result.pagination.hasMore).toBe(true);
      expect(result.pagination.cursor).not.toBeNull();
    });
  });

  describe('findOne', () => {
    it('throws when the notification does not exist for this project', async () => {
      (prisma.notification.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.findOne('proj_1', 'missing')).rejects.toThrow(
        NotFoundError,
      );
    });

    it('returns a normalized shape with a lowercase deliveryTimeline status', async () => {
      (prisma.notification.findFirst as jest.Mock).mockResolvedValue({
        id: 'notif_1',
        userId: 'usr_1',
        type: 'order.shipped',
        templateId: null,
        status: 'DELIVERED',
        channelsResolved: ['email'],
        data: { orderNumber: '#1' },
        createdAt: new Date('2024-01-01'),
        deliveryLogs: [
          {
            channel: 'email',
            status: 'DELIVERED',
            provider: 'resend',
            providerMsgId: 'msg_1',
            durationMs: 12,
            attempt: 1,
            errorCode: null,
            errorMessage: null,
            createdAt: new Date('2024-01-01T00:00:01Z'),
          },
        ],
      });

      const result = await service.findOne('proj_1', 'notif_1');

      expect(result.status).toBe('delivered');
      expect(result.channels).toEqual(['email']);
      expect(result.deliveryTimeline[0]).toMatchObject({
        channel: 'email',
        status: 'delivered',
      });
    });
  });
});
