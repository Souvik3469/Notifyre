import { NotificationStore } from './store'
import { PreferencesStore } from './preferences-store'
import { connectSocket, emitMarkRead, emitGetPreferences, emitSetPreferences } from './socket'
import { createBellButton } from './ui/bell'
import { createPanel } from './ui/panel'
import { WIDGET_STYLES } from './ui/styles'
import type { InitNotifyreOptions } from './types'

const STYLE_TAG_ID = 'nfy-widget-styles'

function injectStyles(): void {
  if (document.getElementById(STYLE_TAG_ID)) return // don't double-inject on repeat init calls
  const style = document.createElement('style')
  style.id = STYLE_TAG_ID
  style.textContent = WIDGET_STYLES
  document.head.appendChild(style)
}

/**
 * Mounts the notification bell onto the page and connects it to the user's
 * real-time notification stream. Call once per page load.
 */
export function initNotifyre(options: InitNotifyreOptions): void {
  injectStyles()

  const store = new NotificationStore()
  const preferencesStore = new PreferencesStore()

  const socket = connectSocket(options.wsUrl, options.token, {
    onNotification: (event) => store.add(event),
    onReadAck: () => {}, // local state already updated optimistically in markRead below
    onPreferences: (preferences) => preferencesStore.setAll(preferences),
  })

  const panel = createPanel(
    store,
    preferencesStore,
    (notificationId) => {
      store.markRead(notificationId)
      emitMarkRead(socket, notificationId)
    },
    (channel, enabled) => {
      const updated = preferencesStore.setChannelEnabled(channel, enabled)
      emitSetPreferences(socket, updated)
    },
    () => emitGetPreferences(socket),
  )

  const { button: bellButton, badge } = createBellButton(() => {
    panel.hidden = !panel.hidden
  })

  store.subscribe(() => {
    const count = store.getUnreadCount()
    badge.hidden = count === 0
    badge.textContent = count > 0 ? String(count) : ''
  })

  const container = document.createElement('div')
  container.className = 'nfy-widget'
  container.appendChild(bellButton)
  container.appendChild(panel)

  document.body.appendChild(container)
}
