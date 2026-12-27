import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Logger, OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRedis } from '@nestjs-modules/ioredis';
import type { Server, Socket } from 'socket.io';
import type Redis from 'ioredis';
import { prisma } from '@notifyre/database';
import { ChannelType } from '@notifyre/types';
import { PreferencesService } from '../modules/preferences/preferences.service';
import {
  INAPP_CHANNEL_PATTERN,
  parseInappChannel,
  widgetRoom,
} from './inapp-channel';

interface WidgetToken {
  userId: string;
  projectId: string;
}

interface PreferenceItemPayload {
  notificationType: string;
  channel: ChannelType;
  enabled: boolean;
}

const VALID_CHANNELS = new Set<string>(Object.values(ChannelType));
const MAX_NOTIFICATION_TYPE_LENGTH = 100;

// Socket messages aren't run through NestJS's ValidationPipe (that's an HTTP-only pipeline) —
// this is the widget's own boundary check against a payload nothing has verified server-side yet.
// Silently drops malformed entries rather than throwing, since the widget is embedded on
// third-party sites and a malformed payload here is a client bug, not something worth a socket
// error for.
function sanitizePreferenceItems(input: unknown): PreferenceItemPayload[] {
  if (!Array.isArray(input)) return [];
  return input.filter((item): item is PreferenceItemPayload => {
    if (typeof item !== 'object' || item === null) return false;
    const candidate = item as Record<string, unknown>;
    return (
      typeof candidate.notificationType === 'string' &&
      candidate.notificationType.length > 0 &&
      candidate.notificationType.length <= MAX_NOTIFICATION_TYPE_LENGTH &&
      typeof candidate.channel === 'string' &&
      VALID_CHANNELS.has(candidate.channel) &&
      typeof candidate.enabled === 'boolean'
    );
  });
}

// socket.io types Socket.data as `any` by default — cast through this once at
// each access point instead of leaving `.data['x']` reads untyped throughout.
type WidgetSocketData = WidgetToken;

function getSocketData(socket: Socket): WidgetSocketData {
  return socket.data as WidgetSocketData;
}

@WebSocketGateway({
  cors: { origin: '*', credentials: false },
  namespace: '/widget',
})
export class NotificationsGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(NotificationsGateway.name);
  private subscriber!: Redis;

  constructor(
    private readonly jwtService: JwtService,
    @InjectRedis() private readonly redis: Redis,
    private readonly preferencesService: PreferencesService,
  ) {}

  async onModuleInit() {
    // Duplicate the Redis connection for subscribing (ioredis requirement)
    this.subscriber = this.redis.duplicate();

    await this.subscriber.psubscribe(INAPP_CHANNEL_PATTERN);

    this.subscriber.on(
      'pmessage',
      (_pattern: string, channel: string, message: string) => {
        this.forwardToRoom(channel, message);
      },
    );
  }

  forwardToRoom(channel: string, message: string): void {
    const target = parseInappChannel(channel);
    if (!target) {
      this.logger.warn(`Dropped in-app message on unrecognized channel`);
      return;
    }
    this.server
      .to(widgetRoom(target.projectId, target.userId))
      .emit('notification', JSON.parse(message));
  }

  async onModuleDestroy() {
    // This duplicated connection isn't Nest-managed, so it isn't closed automatically —
    // without this, the process (and any test suite) hangs on an open handle at shutdown.
    await this.subscriber?.quit();
  }

  async handleConnection(socket: Socket) {
    try {
      const token = socket.handshake.auth['token'] as string | undefined;
      if (!token) {
        this.rejectConnection(socket, 'no token');
        return;
      }

      const payload = this.jwtService.verify<WidgetToken>(token);
      if (!payload.projectId || !payload.userId) {
        this.rejectConnection(socket, 'token missing projectId or userId');
        return;
      }
      const data = getSocketData(socket);
      data.userId = payload.userId;
      data.projectId = payload.projectId;

      await socket.join(widgetRoom(payload.projectId, payload.userId));
      this.logger.log(`Widget connected: userId=${payload.userId}`);
    } catch (err) {
      // The error's name (TokenExpiredError, JsonWebTokenError, ...) is the signal worth
      // aggregating. Never the token, and never the message: jsonwebtoken can echo token
      // contents in it (e.g. "jwt malformed" variants).
      this.rejectConnection(
        socket,
        err instanceof Error ? err.name : 'unknown error',
      );
    }
  }

  // security-audit.md #10: a rejected connection used to leave no trace, so token probing or a
  // forged-token run was invisible. Logged at warn so it can be counted and alerted on.
  private rejectConnection(socket: Socket, reason: string): void {
    this.logger.warn(`Widget connection rejected: ${reason}`);
    socket.disconnect();
  }

  handleDisconnect(socket: Socket) {
    this.logger.log(
      `Widget disconnected: userId=${getSocketData(socket).userId ?? 'unknown'}`,
    );
  }

  @SubscribeMessage('mark_read')
  async handleMarkRead(
    @ConnectedSocket() socket: Socket,
    @MessageBody() data: { notificationId: string },
  ) {
    const { userId, projectId } = getSocketData(socket);

    // updateMany (not update) so a notificationId belonging to another user/project
    // just no-ops instead of throwing — the socket only proves who the caller is,
    // not that they own this specific notification.
    await prisma.notification.updateMany({
      where: { id: data.notificationId, userId, projectId },
      data: { readAt: new Date() },
    });

    this.logger.log(`Mark read: ${data.notificationId} by ${userId}`);
    socket.emit('notification.read', { notificationId: data.notificationId });
  }

  @SubscribeMessage('get_preferences')
  async handleGetPreferences(@ConnectedSocket() socket: Socket) {
    const { userId, projectId } = getSocketData(socket);
    const { preferences } = await this.preferencesService.findAll(
      projectId,
      userId,
    );
    socket.emit('preferences', { preferences });
  }

  @SubscribeMessage('set_preferences')
  async handleSetPreferences(
    @ConnectedSocket() socket: Socket,
    @MessageBody() data: { preferences: unknown },
  ) {
    const { userId, projectId } = getSocketData(socket);
    const items = sanitizePreferenceItems(data?.preferences);

    await this.preferencesService.upsertMany(projectId, userId, {
      preferences: items,
    });

    // Echo back the server's own view of the full list — same reasoning as
    // preferences.controller.ts's dashboard consumer re-fetching after a PUT:
    // don't make the client guess what was actually persisted.
    const { preferences } = await this.preferencesService.findAll(
      projectId,
      userId,
    );
    socket.emit('preferences', { preferences });
  }
}
