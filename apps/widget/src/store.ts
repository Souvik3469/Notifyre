import type { IncomingNotificationEvent, WidgetNotification } from './types'

type Listener = () => void

/** In-memory notification list + unread count. No framework, so subscribers are plain callbacks. */
export class NotificationStore {
  private notifications: WidgetNotification[] = []
  private readonly listeners = new Set<Listener>()

  getAll(): WidgetNotification[] {
    return this.notifications
  }

  getUnreadCount(): number {
    return this.notifications.filter((n) => !n.read).length
  }

  add(event: IncomingNotificationEvent): void {
    this.notifications = [{ ...event, read: false }, ...this.notifications]
    this.emit()
  }

  markRead(notificationId: string): void {
    this.notifications = this.notifications.map((n) =>
      n.id === notificationId ? { ...n, read: true } : n,
    )
    this.emit()
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }
}
