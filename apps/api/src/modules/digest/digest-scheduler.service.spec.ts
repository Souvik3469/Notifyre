import { Logger } from '@nestjs/common';
import { prisma } from '@notifyre/database';
import {
  DigestSchedulerService,
  DIGEST_INTERVAL_MS,
} from './digest-scheduler.service';
import { JOB_NAMES, ChannelType } from '@notifyre/types';

jest.mock('@notifyre/database', () => ({
  prisma: { pendingDigestItem: { groupBy: jest.fn() } },
}));

const GROUP = {
  projectId: 'proj_1',
  userId: 'usr_1',
  notificationType: 'order.shipped',
  channel: ChannelType.EMAIL,
};

describe('DigestSchedulerService', () => {
  let queue: { add: jest.Mock };
  let service: DigestSchedulerService;

  beforeEach(() => {
    jest.clearAllMocks();
    queue = { add: jest.fn().mockResolvedValue(undefined) };
    service = new DigestSchedulerService(queue as never);
  });

  function jobOptions(call: number): { jobId: string; delay: number } {
    return queue.add.mock.calls[call][2] as { jobId: string; delay: number };
  }

  describe('schedule', () => {
    it('enqueues a delayed PROCESS_DIGEST job that fires at the end of the current window', async () => {
      const windowStart = DIGEST_INTERVAL_MS * 10;

      await service.schedule(GROUP, windowStart + 1000);

      expect(queue.add).toHaveBeenCalledWith(
        JOB_NAMES.PROCESS_DIGEST,
        GROUP,
        expect.objectContaining({
          delay: DIGEST_INTERVAL_MS - 1000,
          attempts: 3,
        }),
      );
      expect(jobOptions(0).jobId).toMatch(/-10$/);
    });

    it('gives every schedule in one window the same job ID, so BullMQ keeps one job', async () => {
      const windowStart = DIGEST_INTERVAL_MS * 10;

      await service.schedule(GROUP, windowStart + 1);
      await service.schedule(GROUP, windowStart + DIGEST_INTERVAL_MS - 1);

      expect(jobOptions(0).jobId).toBe(jobOptions(1).jobId);
    });

    it('uses a new job ID in the next window, so an item arriving mid-run is not dropped', async () => {
      const windowStart = DIGEST_INTERVAL_MS * 10;

      await service.schedule(GROUP, windowStart);
      await service.schedule(GROUP, windowStart + DIGEST_INTERVAL_MS);

      expect(jobOptions(0).jobId).not.toBe(jobOptions(1).jobId);
    });

    it('gives different groups different job IDs', async () => {
      await service.schedule(GROUP, 0);
      await service.schedule({ ...GROUP, channel: ChannelType.INAPP }, 0);

      expect(jobOptions(0).jobId).not.toBe(jobOptions(1).jobId);
    });

    it('never puts a colon in the job ID, which BullMQ rejects, even when the userId has one', async () => {
      await service.schedule({ ...GROUP, userId: 'tenant:42:user' }, 0);

      expect(jobOptions(0).jobId).not.toContain(':');
    });
  });

  describe('onApplicationBootstrap (boot sweep)', () => {
    it('schedules one job per group that still has unprocessed items', async () => {
      (prisma.pendingDigestItem.groupBy as jest.Mock).mockResolvedValue([
        { ...GROUP },
        { ...GROUP, channel: 'inapp' },
        { ...GROUP, userId: 'usr_2', notificationType: 'comment.reply' },
      ]);

      await service.onApplicationBootstrap();

      expect(prisma.pendingDigestItem.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          by: ['projectId', 'userId', 'notificationType', 'channel'],
          where: { processedAt: null },
        }),
      );
      expect(queue.add).toHaveBeenCalledTimes(3);
    });

    it('does nothing when no items are pending', async () => {
      (prisma.pendingDigestItem.groupBy as jest.Mock).mockResolvedValue([]);

      await service.onApplicationBootstrap();

      expect(queue.add).not.toHaveBeenCalled();
    });

    it('logs an error instead of failing boot when the database is unreachable', async () => {
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      (prisma.pendingDigestItem.groupBy as jest.Mock).mockRejectedValue(
        new Error('compute time quota exceeded'),
      );

      await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();

      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('compute time quota exceeded'),
      );
      errorSpy.mockRestore();
    });
  });
});
