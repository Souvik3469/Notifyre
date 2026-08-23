import { prisma } from '@notifyre/database';
import { PreferencesService } from './preferences.service';
import { ChannelType } from '@notifyre/types';

jest.mock('@notifyre/database', () => ({
  prisma: {
    userPreference: { findMany: jest.fn(), upsert: jest.fn() },
    $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
  },
}));

describe('PreferencesService', () => {
  let cache: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let service: PreferencesService;

  beforeEach(() => {
    jest.clearAllMocks();
    cache = {
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn().mockResolvedValue(undefined),
    };
    service = new PreferencesService(cache as never);
  });

  describe('findAll', () => {
    it('returns the preferences scoped to project + user', async () => {
      (prisma.userPreference.findMany as jest.Mock).mockResolvedValue([
        {
          notificationType: '*',
          channel: 'sms',
          enabled: false,
          frequency: 'INSTANT',
        },
      ]);

      const result = await service.findAll('proj_1', 'usr_1');

      expect(result).toEqual({
        userId: 'usr_1',
        preferences: [
          {
            notificationType: '*',
            channel: 'sms',
            enabled: false,
            frequency: 'INSTANT',
          },
        ],
      });
      expect(prisma.userPreference.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { projectId: 'proj_1', userId: 'usr_1' },
        }),
      );
    });
  });

  describe('upsertMany', () => {
    it('upserts each preference and reports the count updated', async () => {
      const result = await service.upsertMany('proj_1', 'usr_1', {
        preferences: [
          {
            notificationType: 'order.shipped',
            channel: ChannelType.EMAIL,
            enabled: false,
          },
          { notificationType: '*', channel: ChannelType.SMS, enabled: false },
        ],
      });

      expect(result).toEqual({ userId: 'usr_1', updated: 2 });
      expect(prisma.userPreference.upsert).toHaveBeenCalledTimes(2);
    });

    it('defaults frequency to INSTANT when omitted', async () => {
      await service.upsertMany('proj_1', 'usr_1', {
        preferences: [
          { notificationType: '*', channel: ChannelType.EMAIL, enabled: true },
        ],
      });

      expect(prisma.userPreference.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({ frequency: 'INSTANT' }),
          create: expect.objectContaining({ frequency: 'INSTANT' }),
        }),
      );
    });

    it('persists an explicit DIGEST frequency', async () => {
      await service.upsertMany('proj_1', 'usr_1', {
        preferences: [
          {
            notificationType: '*',
            channel: ChannelType.EMAIL,
            enabled: true,
            frequency: 'DIGEST' as never,
          },
        ],
      });

      expect(prisma.userPreference.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({ frequency: 'DIGEST' }),
          create: expect.objectContaining({ frequency: 'DIGEST' }),
        }),
      );
    });

    it("invalidates RoutingService's cache entry for every notificationType touched", async () => {
      await service.upsertMany('proj_1', 'usr_1', {
        preferences: [
          {
            notificationType: 'order.shipped',
            channel: ChannelType.EMAIL,
            enabled: false,
          },
          {
            notificationType: 'order.shipped',
            channel: ChannelType.SMS,
            enabled: true,
          },
          { notificationType: '*', channel: ChannelType.SMS, enabled: false },
        ],
      });

      // Two distinct notificationTypes touched ('order.shipped' twice, '*' once) → 2 cache deletes
      expect(cache.del).toHaveBeenCalledTimes(2);
      expect(cache.del).toHaveBeenCalledWith(
        'prefs:proj_1:usr_1:order.shipped',
      );
      expect(cache.del).toHaveBeenCalledWith('prefs:proj_1:usr_1:*');
    });
  });
});
