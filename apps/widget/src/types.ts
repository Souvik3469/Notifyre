export interface InitNotifyreOptions {
  userId: string
  token: string
  /** WebSocket server origin, without the /widget namespace path. Defaults to production. */
  wsUrl?: string
}

/** Raw shape pushed over the socket by NotificationsGateway (apps/api). */
export interface IncomingNotificationEvent {
  id: string
  type: string
  title: string
  body: string
  actionUrl?: string
  createdAt: string
}

export interface WidgetNotification extends IncomingNotificationEvent {
  read: boolean
}

export type ChannelType = 'email' | 'inapp' | 'push' | 'sms'

export interface PreferenceEntry {
  notificationType: string
  channel: ChannelType
  enabled: boolean
}
