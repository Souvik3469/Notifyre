import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets'
import { Logger } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { InjectRedis } from '@nestjs-modules/ioredis'
import type { Server, Socket } from 'socket.io'
import type Redis from 'ioredis'

interface WidgetToken {
  userId: string
  projectId: string
}

@WebSocketGateway({
  cors: { origin: '*', credentials: false },
  namespace: '/widget',
})
export class NotificationsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server

  private readonly logger = new Logger(NotificationsGateway.name)
  private subscriber!: Redis

  constructor(
    private readonly jwtService: JwtService,
    @InjectRedis() private readonly redis: Redis,
  ) {}

  async onModuleInit() {
    // Duplicate the Redis connection for subscribing (ioredis requirement)
    this.subscriber = this.redis.duplicate()

    await this.subscriber.psubscribe('notify:*')

    this.subscriber.on('pmessage', (_pattern: string, channel: string, message: string) => {
      const userId = channel.replace('notify:', '')
      this.server.to(`room:${userId}`).emit('notification', JSON.parse(message))
    })
  }

  async handleConnection(socket: Socket) {
    try {
      const token = socket.handshake.auth['token'] as string | undefined
      if (!token) {
        socket.disconnect()
        return
      }

      const payload = this.jwtService.verify<WidgetToken>(token)
      socket.data['userId'] = payload.userId
      socket.data['projectId'] = payload.projectId

      await socket.join(`room:${payload.userId}`)
      this.logger.log(`Widget connected: userId=${payload.userId}`)
    } catch {
      socket.disconnect()
    }
  }

  handleDisconnect(socket: Socket) {
    this.logger.log(`Widget disconnected: userId=${socket.data['userId'] ?? 'unknown'}`)
  }

  @SubscribeMessage('mark_read')
  handleMarkRead(
    @ConnectedSocket() socket: Socket,
    @MessageBody() data: { notificationId: string },
  ) {
    this.logger.log(`Mark read: ${data.notificationId} by ${socket.data['userId']}`)
    // Delivery tracking update — handled via HTTP API for durability
    socket.emit('notification.read', { notificationId: data.notificationId })
  }
}
