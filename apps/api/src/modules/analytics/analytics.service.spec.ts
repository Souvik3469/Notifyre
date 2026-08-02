import { prisma } from '@notifyre/database';
import { AnalyticsService } from './analytics.service';

jest.mock('@notifyre/database', () => ({
  prisma: {
    deliveryLog: { groupBy: jest.fn() },
    $queryRaw: jest.fn(),
  },
  Prisma: {
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({
      strings,
      values,
    }),
    empty: { strings: [], values: [] },
  },
}));

describe('AnalyticsService', () => {
  let service: AnalyticsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AnalyticsService();
  });

  describe('getOverview', () => {
    it('aggregates counts per channel and computes totals + deliveryRate', async () => {
      (prisma.deliveryLog.groupBy as jest.Mock).mockResolvedValue([
        { channel: 'email', status: 'DELIVERED', _count: { _all: 8 } },
        { channel: 'email', status: 'FAILED', _count: { _all: 2 } },
        { channel: 'inapp', status: 'DELIVERED', _count: { _all: 5 } },
      ]);

      const result = await service.getOverview('proj_1', {});

      expect(result.totals).toEqual({
        sent: 15,
        delivered: 13,
        failed: 2,
        deliveryRate: 0.867,
      });
      expect(result.byChannel).toEqual({
        email: { sent: 10, delivered: 8, failed: 2 },
        inapp: { sent: 5, delivered: 5, failed: 0 },
      });
    });

    it('folds BOUNCED into the failed bucket', async () => {
      (prisma.deliveryLog.groupBy as jest.Mock).mockResolvedValue([
        { channel: 'email', status: 'DELIVERED', _count: { _all: 1 } },
        { channel: 'email', status: 'BOUNCED', _count: { _all: 1 } },
      ]);

      const result = await service.getOverview('proj_1', {});

      expect(result.totals).toEqual({
        sent: 2,
        delivered: 1,
        failed: 1,
        deliveryRate: 0.5,
      });
    });

    it('returns a deliveryRate of 0 instead of NaN/Infinity when nothing was sent', async () => {
      (prisma.deliveryLog.groupBy as jest.Mock).mockResolvedValue([]);

      const result = await service.getOverview('proj_1', {});

      expect(result.totals).toEqual({
        sent: 0,
        delivered: 0,
        failed: 0,
        deliveryRate: 0,
      });
    });

    it('scopes the groupBy query to the given project, terminal statuses, and channel filter', async () => {
      (prisma.deliveryLog.groupBy as jest.Mock).mockResolvedValue([]);

      await service.getOverview('proj_1', { channel: 'email' as never });

      expect(prisma.deliveryLog.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: 'proj_1',
            status: { in: ['DELIVERED', 'FAILED', 'BOUNCED'] },
            channel: 'email',
          }),
        }),
      );
    });

    it('defaults the period to epoch through now when from/to are omitted', async () => {
      (prisma.deliveryLog.groupBy as jest.Mock).mockResolvedValue([]);

      const result = await service.getOverview('proj_1', {});

      expect(result.period.from).toBe(new Date(0).toISOString());
    });
  });

  describe('getTimeseries', () => {
    it('groups raw rows into one entry per bucket timestamp', async () => {
      const bucket1 = new Date('2024-03-27T00:00:00.000Z');
      const bucket2 = new Date('2024-03-28T00:00:00.000Z');
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([
        { bucket: bucket1, status: 'DELIVERED', count: 4n },
        { bucket: bucket1, status: 'FAILED', count: 1n },
        { bucket: bucket2, status: 'DELIVERED', count: 2n },
      ]);

      const result = await service.getTimeseries('proj_1', {});

      expect(result.granularity).toBe('day');
      expect(result.series).toEqual([
        { timestamp: bucket1.toISOString(), sent: 5, delivered: 4, failed: 1 },
        { timestamp: bucket2.toISOString(), sent: 2, delivered: 2, failed: 0 },
      ]);
    });

    it('defaults to day granularity for anything other than "hour"', async () => {
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([]);

      const result = await service.getTimeseries('proj_1', {});

      expect(result.granularity).toBe('day');
    });

    it('uses hour granularity when explicitly requested', async () => {
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([]);

      const result = await service.getTimeseries('proj_1', {
        granularity: 'hour',
      });

      expect(result.granularity).toBe('hour');
    });

    it('converts bigint counts from the raw query into regular numbers', async () => {
      const bucket = new Date('2024-03-27T00:00:00.000Z');
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([
        { bucket, status: 'DELIVERED', count: 1000000000000n },
      ]);

      const result = await service.getTimeseries('proj_1', {});

      expect(result.series[0]).toMatchObject({
        sent: 1000000000000,
        delivered: 1000000000000,
      });
      expect(typeof result.series[0]?.sent).toBe('number');
    });
  });
});
