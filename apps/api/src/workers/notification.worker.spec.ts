import { prisma } from '@notifyre/database';
import { NotificationWorker } from './notification.worker';
import { NotificationStatus } from '@notifyre/types';

jest.mock('@notifyre/database', () => ({
  prisma: {
    notification: { findUnique: jest.fn(), update: jest.fn() },
    pendingDigestItem: { createMany: jest.fn() },
  },
  Prisma: {},
}));

function makeJob(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    data: {
      notificationId: 'notif_1',
      projectId: 'proj_1',
      userId: 'usr_1',
      type: 'order.shipped',
      data: {},
      channelsOverride: undefined,
      ...overrides,
    },
    attemptsMade: 0,
  } as never;
}

describe('NotificationWorker', () => {
  let routingService: { resolve: jest.Mock };
  let deliveryService: {
    updateNotificationStatus: jest.Mock;
    resolveNotificationStatus: jest.Mock;
    log: jest.Mock;
  };
  let providerFactory: { getProvider: jest.Mock };
  let provider: { name: string; send: jest.Mock };
  let digestScheduler: { schedule: jest.Mock };
  let worker: NotificationWorker;

  beforeEach(() => {
    jest.clearAllMocks();

    (prisma.notification.findUnique as jest.Mock).mockResolvedValue({
      id: 'notif_1',
      project: { defaultChannels: ['email', 'inapp'] },
      template: null,
    });

    provider = {
      name: 'stub',
      send: jest.fn().mockResolvedValue({ messageId: 'msg_1' }),
    };
    providerFactory = { getProvider: jest.fn().mockReturnValue(provider) };
    routingService = { resolve: jest.fn() };
    deliveryService = {
      updateNotificationStatus: jest.fn().mockResolvedValue(undefined),
      resolveNotificationStatus: jest.fn().mockResolvedValue(undefined),
      log: jest.fn().mockResolvedValue(undefined),
    };

    digestScheduler = { schedule: jest.fn().mockResolvedValue(undefined) };

    worker = new NotificationWorker(
      routingService as never,
      deliveryService,
      providerFactory as never,
      digestScheduler as never,
    );
  });

  it('marks FAILED when no channels resolve at all (neither immediate nor digest)', async () => {
    routingService.resolve.mockResolvedValue({ immediate: [], digest: [] });

    await worker.process(makeJob());

    expect(deliveryService.updateNotificationStatus).toHaveBeenCalledWith(
      'notif_1',
      NotificationStatus.FAILED,
    );
    expect(provider.send).not.toHaveBeenCalled();
    expect(prisma.pendingDigestItem.createMany).not.toHaveBeenCalled();
  });

  it('sends immediate channels and resolves the final status when nothing is deferred', async () => {
    routingService.resolve.mockResolvedValue({
      immediate: ['email', 'inapp'],
      digest: [],
    });

    await worker.process(makeJob());

    expect(prisma.notification.update).toHaveBeenCalledWith({
      where: { id: 'notif_1' },
      data: { channelsResolved: ['email', 'inapp'] },
    });
    expect(deliveryService.updateNotificationStatus).toHaveBeenCalledWith(
      'notif_1',
      NotificationStatus.SENDING,
    );
    expect(provider.send).toHaveBeenCalledTimes(2);
    expect(deliveryService.resolveNotificationStatus).toHaveBeenCalledWith(
      'notif_1',
    );
    expect(prisma.pendingDigestItem.createMany).not.toHaveBeenCalled();
    expect(digestScheduler.schedule).not.toHaveBeenCalled();
  });

  it('writes a PendingDigestItem per digest channel and never sends or transitions to SENDING when fully deferred', async () => {
    routingService.resolve.mockResolvedValue({
      immediate: [],
      digest: ['email'],
    });

    await worker.process(makeJob());

    expect(prisma.pendingDigestItem.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          projectId: 'proj_1',
          userId: 'usr_1',
          notificationType: 'order.shipped',
          channel: 'email',
          notificationId: 'notif_1',
        }),
      ],
    });
    expect(prisma.notification.update).toHaveBeenCalledWith({
      where: { id: 'notif_1' },
      data: { channelsResolved: ['email'] },
    });
    expect(digestScheduler.schedule).toHaveBeenCalledWith({
      projectId: 'proj_1',
      userId: 'usr_1',
      notificationType: 'order.shipped',
      channel: 'email',
    });
    // The digest job must not be able to run before the rows it processes exist.
    expect(
      (prisma.pendingDigestItem.createMany as jest.Mock).mock
        .invocationCallOrder[0],
    ).toBeLessThan(digestScheduler.schedule.mock.invocationCallOrder[0]);
    // Fully deferred is not a failure and not "sending" — status is left as-is (QUEUED).
    expect(deliveryService.updateNotificationStatus).not.toHaveBeenCalled();
    expect(provider.send).not.toHaveBeenCalled();
    expect(deliveryService.resolveNotificationStatus).not.toHaveBeenCalled();
  });

  it('handles a mix of immediate and digest channels: sends one, defers the other', async () => {
    routingService.resolve.mockResolvedValue({
      immediate: ['inapp'],
      digest: ['email'],
    });

    await worker.process(makeJob());

    expect(prisma.pendingDigestItem.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ channel: 'email' })],
    });
    expect(prisma.notification.update).toHaveBeenCalledWith({
      where: { id: 'notif_1' },
      data: { channelsResolved: ['inapp', 'email'] },
    });
    expect(deliveryService.updateNotificationStatus).toHaveBeenCalledWith(
      'notif_1',
      NotificationStatus.SENDING,
    );
    expect(provider.send).toHaveBeenCalledTimes(1);
    expect(deliveryService.resolveNotificationStatus).toHaveBeenCalledWith(
      'notif_1',
    );
    expect(digestScheduler.schedule).toHaveBeenCalledTimes(1);
    expect(digestScheduler.schedule).toHaveBeenCalledWith(
      expect.objectContaining({ channel: 'email' }),
    );
  });

  it('skips processing entirely when the notification row is missing', async () => {
    (prisma.notification.findUnique as jest.Mock).mockResolvedValue(null);

    await worker.process(makeJob());

    expect(routingService.resolve).not.toHaveBeenCalled();
  });
});
