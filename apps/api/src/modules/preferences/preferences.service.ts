import { Injectable, Inject } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { prisma } from '@notifyre/database';
import { NotificationFrequency } from '@notifyre/types';
import type { SetPreferencesDto } from './dto/set-preferences.dto';

@Injectable()
export class PreferencesService {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async findAll(projectId: string, userId: string) {
    const preferences = await prisma.userPreference.findMany({
      where: { projectId, userId },
      select: {
        notificationType: true,
        channel: true,
        enabled: true,
        frequency: true,
      },
    });

    return { userId, preferences };
  }

  async upsertMany(projectId: string, userId: string, dto: SetPreferencesDto) {
    await prisma.$transaction(
      dto.preferences.map((pref) => {
        const frequency = pref.frequency ?? NotificationFrequency.INSTANT;
        return prisma.userPreference.upsert({
          where: {
            projectId_userId_notificationType_channel: {
              projectId,
              userId,
              notificationType: pref.notificationType,
              channel: pref.channel,
            },
          },
          update: { enabled: pref.enabled, frequency },
          create: {
            projectId,
            userId,
            notificationType: pref.notificationType,
            channel: pref.channel,
            enabled: pref.enabled,
            frequency,
          },
        });
      }),
    );

    // RoutingService caches preferences per (projectId, userId, notificationType) for
    // 5 minutes (routing.service.ts) — without this, a just-written preference
    // wouldn't take effect on sends for up to 5 minutes. Note: updating a '*'
    // (wildcard) preference only invalidates the '*' cache entry itself — any
    // specific notificationType already cached with the old wildcard value baked
    // in stays stale for up to 5 minutes. Acceptable bounded-staleness trade-off
    // rather than tracking every type ever seen per user.
    const touchedTypes = new Set(
      dto.preferences.map((pref) => pref.notificationType),
    );
    await Promise.all(
      [...touchedTypes].map((type) =>
        this.cache.del(`prefs:${projectId}:${userId}:${type}`),
      ),
    );

    return { userId, updated: dto.preferences.length };
  }
}
