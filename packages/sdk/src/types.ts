export type ChannelType = 'email' | 'inapp' | 'push' | 'sms'

export interface SendNotificationInput {
  userId: string
  type: string
  idempotencyKey: string
  data: Record<string, unknown>
  templateId?: string
  channels?: ChannelType[]
  /** ISO 8601 datetime to deliver at instead of immediately. A past time is treated as immediate. */
  scheduledAt?: string
}

export interface SendNotificationResult {
  notificationId: string
  status: string
  channels: string[]
  duplicate: boolean
  scheduledAt: string | null
}

export interface ListNotificationsQuery {
  userId?: string
  type?: string
  status?: string
  limit?: number
  cursor?: string
}

export interface NotificationSummary {
  id: string
  userId: string
  type: string
  status: string
  channels: string[]
  createdAt: string
  scheduledAt: string | null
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
  scheduledAt: string | null
  deliveryTimeline: DeliveryTimelineEntry[]
}

export interface CreateProjectInput {
  name: string
  ownerEmail: string
}

export interface ApiKeyIssued {
  id: string
  name: string
  key: string
  prefix: string
  createdAt: string
}

export interface CreateProjectResult {
  project: { id: string; name: string; mode: string }
  apiKey: ApiKeyIssued
}

export interface CurrentProjectResult {
  id: string
  name: string
  mode: string
}

export interface ApiKeySummary {
  id: string
  name: string
  keyPrefix: string
  lastUsedAt: string | null
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
}

export interface EmailTemplateContent {
  subject?: string
  html?: string
  text?: string
}

export interface InAppTemplateContent {
  title?: string
  body?: string
  actionUrl?: string
}

export interface CreateTemplateInput {
  name: string
  type: string
  email?: EmailTemplateContent
  inapp?: InAppTemplateContent
}

export type UpdateTemplateInput = Partial<CreateTemplateInput>

export interface TemplateSummary {
  id: string
  name: string
  type: string
  createdAt: string
  updatedAt: string
}

export interface TemplateDetail {
  id: string
  projectId: string
  name: string
  type: string
  emailSubject: string | null
  emailHtml: string | null
  emailText: string | null
  inappTitle: string | null
  inappBody: string | null
  inappActionUrl: string | null
  createdAt: string
  updatedAt: string
}

export type NotificationFrequency = 'INSTANT' | 'DIGEST'

export interface PreferenceEntry {
  notificationType: string
  channel: ChannelType
  enabled: boolean
  /** INSTANT (default) sends immediately; DIGEST batches into a periodic summary instead. */
  frequency?: NotificationFrequency
}

export interface GetPreferencesResult {
  userId: string
  preferences: PreferenceEntry[]
}

export interface SetPreferencesResult {
  userId: string
  updated: number
}

export interface MintWidgetTokenResult {
  token: string
  expiresAt: string
}

export interface AnalyticsQuery {
  from?: string
  to?: string
  channel?: ChannelType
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

export interface TimeseriesQuery extends AnalyticsQuery {
  granularity?: 'hour' | 'day'
}

export interface TimeseriesBucket extends ChannelTotals {
  timestamp: string
}

export interface AnalyticsTimeseries {
  granularity: 'hour' | 'day'
  series: TimeseriesBucket[]
}
