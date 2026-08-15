import type { NotificationStore } from '../store'
import type { PreferencesStore } from '../preferences-store'
import { createPreferencesView } from './preferences-view'
import type { ChannelType } from '../types'

// The server (inapp.provider.ts) already rejects non-http(s) actionUrl schemes before
// publishing — this is a defense-in-depth check, not the only line of defense.
function isSafeUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

// Plain glyphs, not SVGs — bell.ts's icon is worth the bytes since it's the widget's
// only always-visible element, but this toggle is a minor in-panel affordance, and every
// byte here counts against coding.md's 15KB gzipped budget.
const GEAR_GLYPH = '⚙'
const BACK_GLYPH = '←'

function createItem(
  notification: ReturnType<NotificationStore['getAll']>[number],
  onMarkRead: (id: string) => void,
): HTMLDivElement {
  const item = document.createElement('div')
  item.className = notification.read ? 'nfy-item' : 'nfy-item nfy-item-unread'

  const title = document.createElement('div')
  title.className = 'nfy-item-title'
  title.textContent = notification.title
  item.appendChild(title)

  const body = document.createElement('div')
  body.className = 'nfy-item-body'
  body.textContent = notification.body
  item.appendChild(body)

  if (notification.actionUrl && isSafeUrl(notification.actionUrl)) {
    const link = document.createElement('a')
    link.className = 'nfy-item-link'
    link.href = notification.actionUrl
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.textContent = 'View'
    item.appendChild(link)
  }

  item.addEventListener('click', () => {
    if (!notification.read) onMarkRead(notification.id)
  })

  return item
}

export function createPanel(
  store: NotificationStore,
  preferencesStore: PreferencesStore,
  onMarkRead: (id: string) => void,
  onTogglePreference: (channel: ChannelType, enabled: boolean) => void,
  onOpenPreferences: () => void,
): HTMLDivElement {
  const panel = document.createElement('div')
  panel.className = 'nfy-panel'
  panel.hidden = true

  const header = document.createElement('div')
  header.className = 'nfy-panel-header'

  const title = document.createElement('span')
  title.className = 'nfy-panel-title'
  title.textContent = 'Notifications'
  header.appendChild(title)

  const toggleButton = document.createElement('button')
  toggleButton.type = 'button'
  toggleButton.className = 'nfy-panel-toggle'
  toggleButton.textContent = GEAR_GLYPH
  header.appendChild(toggleButton)

  const body = document.createElement('div')
  body.className = 'nfy-panel-body'
  const notificationsView = document.createElement('div')
  const preferencesView = createPreferencesView(preferencesStore, onTogglePreference)

  let showingPreferences = false

  function renderNotifications(): void {
    notificationsView.replaceChildren() // clears without innerHTML

    const notifications = store.getAll()
    if (notifications.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'nfy-empty'
      empty.textContent = 'No notifications yet'
      notificationsView.appendChild(empty)
      return
    }

    for (const notification of notifications) {
      notificationsView.appendChild(createItem(notification, onMarkRead))
    }
  }

  function renderBody(): void {
    body.replaceChildren(showingPreferences ? preferencesView : notificationsView)
    title.textContent = showingPreferences ? 'Preferences' : 'Notifications'
    toggleButton.textContent = showingPreferences ? BACK_GLYPH : GEAR_GLYPH
    toggleButton.setAttribute(
      'aria-label',
      showingPreferences ? 'Back to notifications' : 'Notification preferences',
    )
  }

  toggleButton.addEventListener('click', () => {
    showingPreferences = !showingPreferences
    if (showingPreferences) onOpenPreferences()
    renderBody()
  })

  store.subscribe(renderNotifications)
  renderNotifications()
  renderBody()

  panel.appendChild(header)
  panel.appendChild(body)

  return panel
}
