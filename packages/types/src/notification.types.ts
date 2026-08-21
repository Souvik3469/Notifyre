export enum NotificationStatus {
  QUEUED = 'QUEUED',
  SENDING = 'SENDING',
  DELIVERED = 'DELIVERED',
  PARTIALLY_DELIVERED = 'PARTIALLY_DELIVERED',
  FAILED = 'FAILED',
}

export enum ChannelType {
  EMAIL = 'email',
  INAPP = 'inapp',
  PUSH = 'push',
  SMS = 'sms',
}

export enum DeliveryStatus {
  QUEUED = 'QUEUED',
  SENDING = 'SENDING',
  DELIVERED = 'DELIVERED',
  FAILED = 'FAILED',
  BOUNCED = 'BOUNCED',
}

export enum NotificationFrequency {
  INSTANT = 'INSTANT',
  DIGEST = 'DIGEST',
}

export interface NotificationPayload {
  userId: string
  type: string
  idempotencyKey: string
  data: Record<string, unknown>
  templateId?: string
  channels?: ChannelType[]
}
