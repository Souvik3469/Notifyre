import { io, type Socket } from 'socket.io-client'
import type { IncomingNotificationEvent, PreferenceEntry } from './types'

const DEFAULT_WS_URL = 'https://notifyre-api.onrender.com'
const WIDGET_NAMESPACE = '/widget'

export interface SocketHandlers {
  onNotification: (event: IncomingNotificationEvent) => void
  /** Server's ack that a mark_read was received — not required to update local state,
   * since markRead() already updates optimistically, but useful for multi-tab sync. */
  onReadAck: (notificationId: string) => void
  /** Sent in response to get_preferences, and again after set_preferences finishes —
   * always the server's own fresh view, never assumed client-side. */
  onPreferences: (preferences: PreferenceEntry[]) => void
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

  socket.on('preferences', (payload: { preferences: PreferenceEntry[] }) => {
    handlers.onPreferences(payload.preferences)
  })

  return socket
}

export function emitMarkRead(socket: Socket, notificationId: string): void {
  socket.emit('mark_read', { notificationId })
}

export function emitGetPreferences(socket: Socket): void {
  socket.emit('get_preferences')
}

export function emitSetPreferences(socket: Socket, preferences: PreferenceEntry[]): void {
  socket.emit('set_preferences', { preferences })
}
