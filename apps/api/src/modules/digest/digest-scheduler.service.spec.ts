import { prisma } from '@notifyre/database';
import { DigestSchedulerService } from './digest-scheduler.service';
import { JOB_NAMES } from '@notifyre/types';

jest.mock('@notifyre/database', () => ({
  prisma: { pendingDigestItem: { groupBy: jest.fn() } },
}));

describe('DigestSchedulerService', () => {
  let queue: { add: jest.Mock };
  let service: DigestSchedulerService;

  beforeEach(() => {
    jest.clearAllMocks();
    queue = { add: jest.fn().mockResolvedValue(undefined) };
    service = new DigestSchedulerService(queue as never);
  });

  it('does nothing when there are no groups with pending items', async () => {
    (prisma.pendingDigestItem.groupBy as jest.Mock).mockResolvedValue([]);

    await service.handleTick();

    expect(queue.add).not.toHaveBeenCalled();
  });

  it('enqueues one PROCESS_DIGEST job per distinct (project, user, type, channel) group', async () => {
    (prisma.pendingDigestItem.groupBy as jest.Mock).mockResolvedValue([
      {
        projectId: 'proj_1',
        userId: 'usr_1',
        notificationType: 'order.shipped',
        channel: 'email',
      },
      {
        projectId: 'proj_1',
        userId: 'usr_1',
        notificationType: 'order.shipped',
        channel: 'inapp',
      },
      {
        projectId: 'proj_1',
        userId: 'usr_2',
        notificationType: 'comment.reply',
        channel: 'email',
      },
    ]);

    await service.handleTick();

    expect(prisma.pendingDigestItem.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ['projectId', 'userId', 'notificationType', 'channel'],
        where: { processedAt: null },
      }),
    );
    expect(queue.add).toHaveBeenCalledTimes(3);
    expect(queue.add).toHaveBeenCalledWith(
      JOB_NAMES.PROCESS_DIGEST,
      {
        projectId: 'proj_1',
        userId: 'usr_1',
        notificationType: 'order.shipped',
        channel: 'email',
      },
      expect.anything(),
    );
  });
});
