import { Injectable, Logger } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { prisma } from '@notifyre/database';
import { ChannelType, NotificationFrequency } from '@notifyre/types';

const PREFS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

interface PreferenceRow {
  notificationType: string;
  channel: string;
  enabled: boolean;
  frequency: string;
}

export interface ResolvedChannels {
  /** Send now, in this same worker run. */
  immediate: ChannelType[];
  /** Deferred — a PendingDigestItem is written instead of sending, to be batched later. */
  digest: ChannelType[];
}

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
  ): Promise<ResolvedChannels> {
    // Override bypasses preference routing entirely — including frequency, so a digest
    // summary itself (always sent with an override) can never be re-deferred into a digest.
    if (channelsOverride?.length) {
      return { immediate: channelsOverride, digest: [] };
    }

    const prefs = await this.getPreferences(
      projectId,
      userId,
      notificationType,
    );

    const immediate: ChannelType[] = [];
    const digest: ChannelType[] = [];

    for (const channel of defaultChannels) {
      // Check type-specific preference first, then global (*) preference
      const typePref = prefs.find(
        (p) => p.notificationType === notificationType && p.channel === channel,
      );
      const globalPref = prefs.find(
        (p) => p.notificationType === '*' && p.channel === channel,
      );
      const activePref = typePref ?? globalPref;

      const enabled = activePref ? activePref.enabled : true;
      if (!enabled) continue;

      // frequency is a plain `String` column in the DB (Prisma has no enum type for it) — it only
      // ever holds one of NotificationFrequency's values, enforced by preferences.service.ts's
      // writes, so it's safe to treat it as the enum here rather than a bare string.
      const frequency =
        (activePref?.frequency as NotificationFrequency | undefined) ??
        NotificationFrequency.INSTANT;
      if (frequency === NotificationFrequency.DIGEST) {
        digest.push(channel as ChannelType);
      } else {
        immediate.push(channel as ChannelType);
      }
    }

    return { immediate, digest };
  }

  private async getPreferences(
    projectId: string,
    userId: string,
    notificationType: string,
  ): Promise<PreferenceRow[]> {
    const cacheKey = `prefs:${projectId}:${userId}:${notificationType}`;
    const cached = await this.cache.get<PreferenceRow[]>(cacheKey);
    if (cached) return cached;

    const prefs = await prisma.userPreference.findMany({
      where: {
        projectId,
        userId,
        notificationType: { in: [notificationType, '*'] },
      },
      select: {
        notificationType: true,
        channel: true,
        enabled: true,
        frequency: true,
      },
    });

    await this.cache.set(cacheKey, prefs, PREFS_CACHE_TTL_MS);
    return prefs;
  }
}
