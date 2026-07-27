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

  it('returns the channelsOverride verbatim, bypassing preference lookups entirely', async () => {
    const result = await service.resolve(
      'proj_1',
      'usr_1',
      'order.shipped',
      ['inapp'],
      [ChannelType.SMS],
    );

    expect(result).toEqual([ChannelType.SMS]);
    expect(prisma.userPreference.findMany).not.toHaveBeenCalled();
  });

  it('uses project defaults when the user has no preferences at all', async () => {
    (prisma.userPreference.findMany as jest.Mock).mockResolvedValue([]);

    const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
      'email',
      'inapp',
    ]);

    expect(result).toEqual(['email', 'inapp']);
  });

  it('excludes a channel the user explicitly disabled for this exact notification type', async () => {
    (prisma.userPreference.findMany as jest.Mock).mockResolvedValue([
      { notificationType: 'order.shipped', channel: 'email', enabled: false },
    ]);

    const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
      'email',
      'inapp',
    ]);

    expect(result).toEqual(['inapp']);
  });

  it('falls back to a wildcard (*) preference when no type-specific one exists', async () => {
    (prisma.userPreference.findMany as jest.Mock).mockResolvedValue([
      { notificationType: '*', channel: 'sms', enabled: false },
    ]);

    const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
      'sms',
      'inapp',
    ]);

    expect(result).toEqual(['inapp']);
  });

  it('prefers the type-specific preference over a conflicting wildcard preference', async () => {
    (prisma.userPreference.findMany as jest.Mock).mockResolvedValue([
      { notificationType: '*', channel: 'email', enabled: false },
      { notificationType: 'order.shipped', channel: 'email', enabled: true },
    ]);

    const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
      'email',
    ]);

    expect(result).toEqual(['email']);
  });

  it('serves preferences from cache on a hit, skipping the DB', async () => {
    cache.get.mockResolvedValue([
      { notificationType: 'order.shipped', channel: 'email', enabled: false },
    ]);

    const result = await service.resolve('proj_1', 'usr_1', 'order.shipped', [
      'email',
      'inapp',
    ]);

    expect(result).toEqual(['inapp']);
    expect(prisma.userPreference.findMany).not.toHaveBeenCalled();
  });
});
