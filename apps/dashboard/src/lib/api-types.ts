export interface CreateProjectInput {
  name: string
}

export interface CreateProjectResult {
  project: { id: string; name: string; mode: string }
  apiKey: { id: string; name: string; key: string; prefix: string; createdAt: string }
}

export interface SignupInput {
  email: string
  password: string
  name: string
}

export interface LoginInput {
  email: string
  password: string
}

export interface AuthUser {
  id: string
  email: string
  name: string
  emailVerified: boolean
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

export interface StatusCheck {
  status: 'up' | 'down'
  latencyMs: number | null
}

export interface BuildInfo {
  version: string
  commit: string
  startedAt: string
  uptimeSeconds: number
}

export interface SystemStatus {
  status: 'operational' | 'degraded'
  checks: {
    database: StatusCheck
    redis: StatusCheck
  }
  build: BuildInfo
  timestamp: string
}

export interface CurrentProjectResult {
  id: string
  name: string
  mode: string
}

export interface MeResult {
  user: AuthUser
  project: CurrentProjectResult | null
  projects: CurrentProjectResult[]
}

export interface SwitchProjectInput {
  projectId: string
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

export interface ApiKeyIssued {
  id: string
  name: string
  key: string
  prefix: string
  createdAt: string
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

export type ChannelType = 'email' | 'inapp' | 'push' | 'sms'

export type NotificationFrequency = 'INSTANT' | 'DIGEST'

export interface PreferenceEntry {
  notificationType: string
  channel: ChannelType
  enabled: boolean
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
