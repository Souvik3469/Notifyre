import { io, type Socket } from 'socket.io-client'
import type { IncomingNotificationEvent } from './types'

const DEFAULT_WS_URL = 'https://api.notifyre.dev'
const WIDGET_NAMESPACE = '/widget'

export interface SocketHandlers {
  onNotification: (event: IncomingNotificationEvent) => void
  /** Server's ack that a mark_read was received — not required to update local state,
   * since markRead() already updates optimistically, but useful for multi-tab sync. */
  onReadAck: (notificationId: string) => void
}

export function connectSocket(wsUrl: string | undefined, token: string, handlers: SocketHandlers): Socket {
  const socket = io(`${wsUrl ?? DEFAULT_WS_URL}${WIDGET_NAMESPACE}`, {
    auth: { token },
  })

  socket.on('notification', (event: IncomingNotificationEvent) => {
    handlers.onNotification(event)
  })

  socket.on('notification.read', (payload: { notificationId: string }) => {
    handlers.onReadAck(payload.notificationId)
  })

  return socket
}

export function emitMarkRead(socket: Socket, notificationId: string): void {
  socket.emit('mark_read', { notificationId })
}
