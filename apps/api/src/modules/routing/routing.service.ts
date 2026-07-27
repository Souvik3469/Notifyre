import { Injectable, Logger } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { prisma } from '@notifyre/database';
import { ChannelType } from '@notifyre/types';

const PREFS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

@Injectable()
export class RoutingService {
  private readonly logger = new Logger(RoutingService.name);

  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async resolve(
    projectId: string,
    userId: string,
    notificationType: string,
    defaultChannels: string[],
    channelsOverride?: ChannelType[],
  ): Promise<ChannelType[]> {
    // Override bypasses preference routing entirely
    if (channelsOverride?.length) {
      return channelsOverride;
    }

    const prefs = await this.getPreferences(
      projectId,
      userId,
      notificationType,
    );

    // Start with project defaults, filter by user preferences
    const resolved = defaultChannels.filter((channel) => {
      // Check type-specific preference first, then global (*) preference
      const typePref = prefs.find(
        (p) => p.notificationType === notificationType && p.channel === channel,
      );
      if (typePref) return typePref.enabled;

      const globalPref = prefs.find(
        (p) => p.notificationType === '*' && p.channel === channel,
      );
      if (globalPref) return globalPref.enabled;

      return true; // no preference = enabled by default
    }) as ChannelType[];

    return resolved;
  }

  private async getPreferences(
    projectId: string,
    userId: string,
    notificationType: string,
  ) {
    const cacheKey = `prefs:${projectId}:${userId}:${notificationType}`;
    const cached =
      await this.cache.get<
        Array<{ notificationType: string; channel: string; enabled: boolean }>
      >(cacheKey);
    if (cached) return cached;

    const prefs = await prisma.userPreference.findMany({
      where: {
        projectId,
        userId,
        notificationType: { in: [notificationType, '*'] },
      },
      select: { notificationType: true, channel: true, enabled: true },
    });

    await this.cache.set(cacheKey, prefs, PREFS_CACHE_TTL_MS);
    return prefs;
  }
}
