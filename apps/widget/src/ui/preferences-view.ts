import type { PreferencesStore } from '../preferences-store'
import type { ChannelType } from '../types'

// Only channels with a built provider (providers/email.provider.ts, inapp.provider.ts) — push
// and sms providers don't exist yet, so a toggle for them would control nothing.
type ShownChannel = 'email' | 'inapp'

const CHANNEL_LABELS: Record<ShownChannel, string> = {
  email: 'Email',
  inapp: 'In-app',
}

const SHOWN_CHANNELS = Object.keys(CHANNEL_LABELS) as ShownChannel[]

export function createPreferencesView(
  store: PreferencesStore,
  onToggle: (channel: ChannelType, enabled: boolean) => void,
): HTMLDivElement {
  const container = document.createElement('div')
  container.className = 'nfy-prefs'

  function render(): void {
    container.replaceChildren() // clears without innerHTML

    for (const channel of SHOWN_CHANNELS) {
      const row = document.createElement('label')
      row.className = 'nfy-prefs-row'

      const label = document.createElement('span')
      label.className = 'nfy-prefs-label'
      label.textContent = CHANNEL_LABELS[channel]
      row.appendChild(label)

      const checkbox = document.createElement('input')
      checkbox.type = 'checkbox'
      checkbox.checked = store.isChannelEnabled(channel)
      // 'click' rather than 'change': a checkbox's activation behavior toggles `checked`
      // before dispatching 'click', so this already sees the new value — and unlike
      // 'change', it fires reliably for both real and synthetic (test) clicks.
      checkbox.addEventListener('click', () => onToggle(channel, checkbox.checked))
      row.appendChild(checkbox)

      container.appendChild(row)
    }
  }

  store.subscribe(render)
  render()

  return container
}
