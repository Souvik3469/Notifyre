export interface SendPayload {
  notificationId: string;
  userId: string;
  type: string;
  data: Record<string, unknown>;
  template: {
    inappTitle: string | null;
    inappBody: string | null;
    inappActionUrl: string | null;
    emailSubject: string | null;
    emailHtml: string | null;
    emailText: string | null;
  } | null;
}

export interface SendResult {
  messageId?: string;
}

export interface NotificationProvider {
  readonly name: string;
  send(payload: SendPayload): Promise<SendResult>;
}
