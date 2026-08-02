import { Injectable } from '@nestjs/common';
import { prisma, Prisma } from '@notifyre/database';
import type { OverviewQueryDto } from './dto/overview-query.dto';
import type { TimeseriesQueryDto } from './dto/timeseries-query.dto';

// A notification-channel attempt is only counted once it reaches a terminal state —
// the transient SENDING row that precedes it isn't a distinct "sent" event.
const TERMINAL_STATUSES = ['DELIVERED', 'FAILED', 'BOUNCED'];

export interface ChannelTotals {
  sent: number;
  delivered: number;
  failed: number;
}

function emptyTotals(): ChannelTotals {
  return { sent: 0, delivered: 0, failed: 0 };
}

function applyRow(bucket: ChannelTotals, status: string, count: number) {
  bucket.sent += count;
  if (status === 'DELIVERED') bucket.delivered += count;
  else bucket.failed += count; // FAILED or BOUNCED
}

function deliveryRate(totals: ChannelTotals): number {
  if (totals.sent === 0) return 0;
  return Math.round((totals.delivered / totals.sent) * 1000) / 1000;
}

@Injectable()
export class AnalyticsService {
  async getOverview(projectId: string, query: OverviewQueryDto) {
    const from = query.from ? new Date(query.from) : new Date(0);
    const to = query.to ? new Date(query.to) : new Date();

    const rows = await prisma.deliveryLog.groupBy({
      by: ['channel', 'status'],
      where: {
        projectId,
        createdAt: { gte: from, lte: to },
        status: { in: TERMINAL_STATUSES },
        ...(query.channel ? { channel: query.channel } : {}),
      },
      _count: { _all: true },
    });

    const byChannel: Record<string, ChannelTotals> = {};
    const totals = emptyTotals();

    for (const row of rows) {
      const bucket = (byChannel[row.channel] ??= emptyTotals());
      applyRow(bucket, row.status, row._count._all);
      applyRow(totals, row.status, row._count._all);
    }

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      totals: { ...totals, deliveryRate: deliveryRate(totals) },
      byChannel,
    };
  }

  async getTimeseries(projectId: string, query: TimeseriesQueryDto) {
    const from = query.from ? new Date(query.from) : new Date(0);
    const to = query.to ? new Date(query.to) : new Date();
    const granularity = query.granularity === 'hour' ? 'hour' : 'day';

    const rows = await prisma.$queryRaw<
      Array<{ bucket: Date; status: string; count: bigint }>
    >`
      SELECT date_trunc(${granularity}, created_at) AS bucket, status, COUNT(*) AS count
      FROM delivery_logs
      WHERE project_id = ${projectId}
        AND created_at >= ${from}
        AND created_at <= ${to}
        AND status IN ('DELIVERED', 'FAILED', 'BOUNCED')
        ${query.channel ? Prisma.sql`AND channel = ${query.channel}` : Prisma.empty}
      GROUP BY bucket, status
      ORDER BY bucket ASC
    `;

    const seriesByBucket = new Map<
      string,
      { timestamp: string } & ChannelTotals
    >();
    for (const row of rows) {
      const timestamp = row.bucket.toISOString();
      const entry = seriesByBucket.get(timestamp) ?? {
        timestamp,
        ...emptyTotals(),
      };
      applyRow(entry, row.status, Number(row.count));
      seriesByBucket.set(timestamp, entry);
    }

    return { granularity, series: [...seriesByBucket.values()] };
  }
}
