import { Injectable, Logger } from '@nestjs/common';
import { InjectRedis } from '@nestjs-modules/ioredis';
import type Redis from 'ioredis';
import type {
  NotificationProvider,
  SendPayload,
  SendResult,
} from './provider.interface';
import { renderTemplate } from './template.renderer';
import { inappChannel } from '../websocket/inapp-channel';

@Injectable()
export class InAppProvider implements NotificationProvider {
  readonly name = 'socket';
  private readonly logger = new Logger(InAppProvider.name);

  constructor(@InjectRedis() private readonly redis: Redis) {}

  async send(payload: SendPayload): Promise<SendResult> {
    const title = this.resolveTitle(payload);
    const body = this.resolveBody(payload);

    const event = {
      id: payload.notificationId,
      type: payload.type,
      title,
      body,
      actionUrl: this.resolveActionUrl(payload),
      createdAt: new Date().toISOString(),
    };

    // Publish to Redis channel — WebSocket server subscribes and pushes to client
    await this.redis.publish(
      inappChannel(payload.projectId, payload.userId),
      JSON.stringify(event),
    );

    return { messageId: payload.notificationId };
  }

  private resolveTitle(payload: SendPayload): string {
    if (payload.template?.inappTitle) {
      return renderTemplate(payload.template.inappTitle, payload.data);
    }
    return (payload.data['inappTitle'] as string) ?? payload.type;
  }

  private resolveBody(payload: SendPayload): string {
    if (payload.template?.inappBody) {
      return renderTemplate(payload.template.inappBody, payload.data);
    }
    return (payload.data['inappBody'] as string) ?? '';
  }

  private resolveActionUrl(payload: SendPayload): string | undefined {
    const url = payload.template?.inappActionUrl
      ? renderTemplate(payload.template.inappActionUrl, payload.data)
      : (payload.data['inappActionUrl'] as string | undefined);

    return url && this.isSafeUrl(url) ? url : undefined;
  }

  private isSafeUrl(url: string): boolean {
    // Only allow http(s) links — reject javascript:/data:/etc, which the widget
    // could otherwise be tricked into navigating to.
    return /^https?:\/\//i.test(url);
  }
}
