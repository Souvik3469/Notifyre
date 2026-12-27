export interface SendPayload {
  notificationId: string;
  /** Scopes the in-app pub/sub channel — userId alone is not unique across projects. */
  projectId: string;
  userId: string;
  type: string;
  /**
   * The owning project's mode, 'test' or 'live'. Providers that reach an
   * external recipient must not actually send for a test-mode project — see
   * EmailProvider.send and security-audit.md #3.
   */
  projectMode: string;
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
  /** True when a provider deliberately skipped a real external send (test mode). */
  sandboxed?: boolean;
}

export interface NotificationProvider {
  readonly name: string;
  send(payload: SendPayload): Promise<SendResult>;
}
