import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import sanitizeHtml from 'sanitize-html';
import type {
  NotificationProvider,
  SendPayload,
  SendResult,
} from './provider.interface';
import { renderTemplate } from './template.renderer';

const EMAIL_ALLOWED_TAGS = sanitizeHtml.defaults.allowedTags.concat([
  'img',
  'h1',
  'h2',
]);
const EMAIL_ALLOWED_ATTRIBUTES = {
  ...sanitizeHtml.defaults.allowedAttributes,
  img: ['src', 'alt', 'width', 'height'],
  a: ['href', 'target', 'rel'],
  '*': ['style'],
};

@Injectable()
export class EmailProvider implements NotificationProvider {
  readonly name = 'resend';
  private readonly resend: Resend;
  private readonly fromEmail: string;
  private readonly logger = new Logger(EmailProvider.name);

  constructor(private readonly configService: ConfigService) {
    this.resend = new Resend(configService.get('resend.apiKey'));
    this.fromEmail = configService.get('resend.fromEmail') ?? '';
  }

  async send(payload: SendPayload): Promise<SendResult> {
    const subject = this.resolveSubject(payload);
    const html = this.resolveHtml(payload);

    if (!subject || !html) {
      throw new Error('Email requires subject and html content');
    }

    const toEmail = payload.data['email'] as string | undefined;
    if (!toEmail) {
      throw new Error('Email channel requires data.email field');
    }

    // Test-mode projects never reach a real inbox (security-audit.md #3). The
    // 'test' label used to be purely cosmetic — a prefix on the API key — while
    // the send pipeline treated test and live identically, which made a free,
    // unverified signup into a working spam relay on this project's own Resend
    // account and shared sender domain. Validation above still runs, so a
    // test-mode send fails on the same bad input a live one would; only the
    // outbound call is skipped.
    if (payload.projectMode === 'test') {
      this.logger.log(
        `[test mode] suppressed email to ${toEmail} for notification ${payload.notificationId}`,
      );
      return { messageId: `test_${payload.notificationId}`, sandboxed: true };
    }

    const { data, error } = await this.resend.emails.send({
      from: this.fromEmail,
      to: toEmail,
      subject,
      html,
      text: this.resolveText(payload) ?? undefined,
    });

    if (error) throw new Error(error.message);

    return { messageId: data?.id };
  }

  private resolveSubject(payload: SendPayload): string | null {
    if (payload.template?.emailSubject) {
      return renderTemplate(payload.template.emailSubject, payload.data);
    }
    return (payload.data['emailSubject'] as string) ?? null;
  }

  private resolveHtml(payload: SendPayload): string | null {
    const rendered = payload.template?.emailHtml
      ? renderTemplate(payload.template.emailHtml, payload.data)
      : ((payload.data['emailHtml'] as string) ?? null);

    return rendered ? this.sanitizeEmailHtml(rendered) : null;
  }

  private sanitizeEmailHtml(html: string): string {
    return sanitizeHtml(html, {
      allowedTags: EMAIL_ALLOWED_TAGS,
      allowedAttributes: EMAIL_ALLOWED_ATTRIBUTES,
      allowedSchemes: ['http', 'https', 'mailto'],
    });
  }

  private resolveText(payload: SendPayload): string | null {
    if (payload.template?.emailText) {
      return renderTemplate(payload.template.emailText, payload.data);
    }
    return (payload.data['emailText'] as string) ?? null;
  }
}
