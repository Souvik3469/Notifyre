export interface CreateProjectInput {
  name: string
  ownerEmail: string
}

export interface CreateProjectResult {
  project: { id: string; name: string; mode: string }
  apiKey: { id: string; name: string; key: string; prefix: string; createdAt: string }
}

export interface NotificationSummary {
  id: string
  userId: string
  type: string
  status: string
  channels: string[]
  createdAt: string
}

export interface ListNotificationsResult {
  data: NotificationSummary[]
  pagination: { cursor: string | null; hasMore: boolean }
}

export interface DeliveryTimelineEntry {
  channel: string
  status: string
  provider: string | null
  providerMsgId: string | null
  durationMs: number | null
  attempt: number
  errorCode: string | null
  errorMessage: string | null
  timestamp: string
}

export interface NotificationDetail {
  id: string
  userId: string
  type: string
  templateId: string | null
  status: string
  channels: string[]
  data: Record<string, unknown>
  createdAt: string
  deliveryTimeline: DeliveryTimelineEntry[]
}

export interface ChannelTotals {
  sent: number
  delivered: number
  failed: number
}

export interface AnalyticsOverview {
  period: { from: string; to: string }
  totals: ChannelTotals & { deliveryRate: number }
  byChannel: Record<string, ChannelTotals>
}

export interface TimeseriesBucket extends ChannelTotals {
  timestamp: string
}

export interface AnalyticsTimeseries {
  granularity: 'hour' | 'day'
  series: TimeseriesBucket[]
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: { field: string; message: string }[] }
}
