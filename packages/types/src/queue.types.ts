import { ChannelType } from './notification.types'

export const QUEUE_NAMES = {
  NOTIFICATION: 'notification',
  DIGEST: 'digest',
} as const

export const JOB_NAMES = {
  SEND_NOTIFICATION: 'send-notification',
  PROCESS_DIGEST: 'process-digest',
} as const

export interface SendNotificationJobPayload {
  notificationId: string
  projectId: string
  userId: string
  type: string
  data: Record<string, unknown>
  templateId?: string
  channelsOverride?: ChannelType[]
  attempt?: number
}

export interface ProcessDigestJobPayload {
  projectId: string
  userId: string
  notificationType: string
  // Not in the original Phase 0 design (which grouped "per user per type" only) — a digest
  // summary has to go out over one specific channel (email needs subject/html, in-app needs
  // title/body), so grouping — and this job — is scoped per channel too.
  channel: ChannelType
}
