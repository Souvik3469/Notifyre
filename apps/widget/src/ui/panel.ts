import type { NotificationStore } from '../store'

// The server (inapp.provider.ts) already rejects non-http(s) actionUrl schemes before
// publishing — this is a defense-in-depth check, not the only line of defense.
function isSafeUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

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

export function createPanel(store: NotificationStore, onMarkRead: (id: string) => void): HTMLDivElement {
  const panel = document.createElement('div')
  panel.className = 'nfy-panel'
  panel.hidden = true

  function render(): void {
    panel.replaceChildren() // clears without innerHTML

    const notifications = store.getAll()
    if (notifications.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'nfy-empty'
      empty.textContent = 'No notifications yet'
      panel.appendChild(empty)
      return
    }

    for (const notification of notifications) {
      panel.appendChild(createItem(notification, onMarkRead))
    }
  }

  store.subscribe(render)
  render()

  return panel
}
