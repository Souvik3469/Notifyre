import { prisma } from '@notifyre/database';
import { RoutingService } from './routing.service';
import { ChannelType } from '@notifyre/types';

jest.mock('@notifyre/database', () => ({
  prisma: { userPreference: { findMany: jest.fn() } },
}));

describe('RoutingService', () => {
  let cache: { get: jest.Mock; set: jest.Mock };
  let service: RoutingService;

  beforeEach(() => {
    jest.clearAllMocks();
    cache = {
      get: jest.fn().mockResolvedValue(undefined),
      set: jest.fn().mockResolvedValue(undefined),
    };
    service = new RoutingService(cache as never);
  });

  it('returns the channelsOverride verbatim as immediate, bypassing preference lookups entirely', async () => {
    const result = await service.resolve(
      'proj_1',
      'usr_1',
      'order.shipped',
      ['inapp'],
      [ChannelType.SMS],
    );

    expect(result).toEqual({ immediate: [ChannelType.SMS], digest: [] });
    expect(prisma.userPreference.findMany).not.toHaveBeenCalled();
  });

  it('uses project defaults when the user has no preferences at all', async () => {
    (prisma.userPreference.findMany as jest.Mock).mockResolvedValue([]);

    const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
      'email',
      'inapp',
    ]);

    expect(result).toEqual({ immediate: ['email', 'inapp'], digest: [] });
  });

  it('excludes a channel the user explicitly disabled for this exact notification type', async () => {
    (prisma.userPreference.findMany as jest.Mock).mockResolvedValue([
      {
        notificationType: 'order.shipped',
        channel: 'email',
        enabled: false,
        frequency: 'INSTANT',
      },
    ]);

    const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
      'email',
      'inapp',
    ]);

    expect(result).toEqual({ immediate: ['inapp'], digest: [] });
  });

  it('falls back to a wildcard (*) preference when no type-specific one exists', async () => {
    (prisma.userPreference.findMany as jest.Mock).mockResolvedValue([
      {
        notificationType: '*',
        channel: 'sms',
        enabled: false,
        frequency: 'INSTANT',
      },
    ]);

    const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
      'sms',
      'inapp',
    ]);

    expect(result).toEqual({ immediate: ['inapp'], digest: [] });
  });

  it('prefers the type-specific preference over a conflicting wildcard preference', async () => {
    (prisma.userPreference.findMany as jest.Mock).mockResolvedValue([
      {
        notificationType: '*',
        channel: 'email',
        enabled: false,
        frequency: 'INSTANT',
      },
      {
        notificationType: 'order.shipped',
        channel: 'email',
        enabled: true,
        frequency: 'INSTANT',
      },
    ]);

    const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
      'email',
    ]);

    expect(result).toEqual({ immediate: ['email'], digest: [] });
  });

  it('serves preferences from cache on a hit, skipping the DB', async () => {
    cache.get.mockResolvedValue([
      {
        notificationType: 'order.shipped',
        channel: 'email',
        enabled: false,
        frequency: 'INSTANT',
      },
    ]);

    const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
      'email',
      'inapp',
    ]);

    expect(result).toEqual({ immediate: ['inapp'], digest: [] });
    expect(prisma.userPreference.findMany).not.toHaveBeenCalled();
  });

  describe('digest frequency', () => {
    it('routes a channel with frequency=DIGEST to digest instead of immediate', async () => {
      (prisma.userPreference.findMany as jest.Mock).mockResolvedValue([
        {
          notificationType: '*',
          channel: 'email',
          enabled: true,
          frequency: 'DIGEST',
        },
      ]);

      const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
        'email',
        'inapp',
      ]);

      expect(result).toEqual({ immediate: ['inapp'], digest: ['email'] });
    });

    it('defaults to immediate (INSTANT) when no frequency is set on the matching preference', async () => {
      (prisma.userPreference.findMany as jest.Mock).mockResolvedValue([
        {
          notificationType: '*',
          channel: 'email',
          enabled: true,
          frequency: 'INSTANT',
        },
      ]);

      const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
        'email',
      ]);

      expect(result).toEqual({ immediate: ['email'], digest: [] });
    });

    it('a disabled channel never reaches digest even if frequency says DIGEST', async () => {
      (prisma.userPreference.findMany as jest.Mock).mockResolvedValue([
        {
          notificationType: '*',
          channel: 'email',
          enabled: false,
          frequency: 'DIGEST',
        },
      ]);

      const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
        'email',
      ]);

      expect(result).toEqual({ immediate: [], digest: [] });
    });

    it('type-specific frequency overrides a conflicting wildcard frequency', async () => {
      (prisma.userPreference.findMany as jest.Mock).mockResolvedValue([
        {
          notificationType: '*',
          channel: 'email',
          enabled: true,
          frequency: 'DIGEST',
        },
        {
          notificationType: 'order.shipped',
          channel: 'email',
          enabled: true,
          frequency: 'INSTANT',
        },
      ]);

      const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
        'email',
      ]);

      expect(result).toEqual({ immediate: ['email'], digest: [] });
    });
  });
});
