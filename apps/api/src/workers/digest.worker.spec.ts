import { prisma } from '@notifyre/database';
import { DigestWorker } from './digest.worker';
import { JOB_NAMES } from '@notifyre/types';

jest.mock('@notifyre/database', () => ({
  prisma: {
    pendingDigestItem: { findMany: jest.fn(), updateMany: jest.fn() },
    notification: { create: jest.fn() },
  },
  Prisma: {},
}));

function makeJob(data: Record<string, unknown>) {
  return { data } as never;
}

describe('DigestWorker', () => {
  let queue: { add: jest.Mock };
  let worker: DigestWorker;

  beforeEach(() => {
    jest.clearAllMocks();
    queue = { add: jest.fn().mockResolvedValue(undefined) };
    worker = new DigestWorker(queue as never);
  });

  it('does nothing when there are no unprocessed items for the group (already handled or stale job)', async () => {
    (prisma.pendingDigestItem.findMany as jest.Mock).mockResolvedValue([]);

    await worker.process(
      makeJob({
        projectId: 'proj_1',
        userId: 'usr_1',
        notificationType: 'order.shipped',
        channel: 'email',
      }),
    );

    expect(prisma.notification.create).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('builds an in-app summary notification and enqueues it with a channelsOverride', async () => {
    (prisma.pendingDigestItem.findMany as jest.Mock).mockResolvedValue([
      { id: 'item_1', data: {} },
      { id: 'item_2', data: {} },
    ]);
    (prisma.notification.create as jest.Mock).mockResolvedValue({
      id: 'notif_digest_1',
    });

    await worker.process(
      makeJob({
        projectId: 'proj_1',
        userId: 'usr_1',
        notificationType: 'order.shipped',
        channel: 'inapp',
      }),
    );

    expect(prisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          projectId: 'proj_1',
          userId: 'usr_1',
          type: 'order.shipped',
          channelsResolved: ['inapp'],
          data: {
            inappTitle: '2 new order.shipped updates',
            inappBody:
              'You have 2 new order.shipped updates since your last digest.',
          },
        }),
      }),
    );
    expect(queue.add).toHaveBeenCalledWith(
      JOB_NAMES.SEND_NOTIFICATION,
      expect.objectContaining({
        notificationId: 'notif_digest_1',
        channelsOverride: ['inapp'],
      }),
      expect.anything(),
    );
    expect(prisma.pendingDigestItem.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['item_1', 'item_2'] } },
      data: { processedAt: expect.any(Date) },
    });
  });

  it('builds an email summary, recovering the recipient address from the first batched item', async () => {
    (prisma.pendingDigestItem.findMany as jest.Mock).mockResolvedValue([
      { id: 'item_1', data: { email: 'ada@example.com' } },
    ]);
    (prisma.notification.create as jest.Mock).mockResolvedValue({
      id: 'notif_digest_2',
    });

    await worker.process(
      makeJob({
        projectId: 'proj_1',
        userId: 'usr_1',
        notificationType: 'order.shipped',
        channel: 'email',
      }),
    );

    expect(prisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          data: {
            email: 'ada@example.com',
            emailSubject: '1 new order.shipped update',
            emailHtml:
              '<p>You have 1 new order.shipped update since your last digest.</p>',
          },
        }),
      }),
    );
  });

  it('generates an idempotencyKey scoped to project/user/type/channel', async () => {
    (prisma.pendingDigestItem.findMany as jest.Mock).mockResolvedValue([
      { id: 'item_1', data: {} },
    ]);
    (prisma.notification.create as jest.Mock).mockResolvedValue({
      id: 'notif_digest_3',
    });

    await worker.process(
      makeJob({
        projectId: 'proj_1',
        userId: 'usr_1',
        notificationType: 'order.shipped',
        channel: 'inapp',
      }),
    );

    const createCall = (prisma.notification.create as jest.Mock).mock
      .calls[0][0];
    expect(createCall.data.idempotencyKey).toMatch(
      /^digest:proj_1:usr_1:order\.shipped:inapp:\d+$/,
    );
  });
});
