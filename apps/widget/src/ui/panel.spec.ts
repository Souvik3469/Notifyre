import { NotificationStore } from '../store'
import { PreferencesStore } from '../preferences-store'
import { createPanel } from './panel'

function makePanel(overrides: {
  store?: NotificationStore
  preferencesStore?: PreferencesStore
  onMarkRead?: jest.Mock
  onTogglePreference?: jest.Mock
  onOpenPreferences?: jest.Mock
} = {}) {
  const store = overrides.store ?? new NotificationStore()
  const preferencesStore = overrides.preferencesStore ?? new PreferencesStore()
  const onMarkRead = overrides.onMarkRead ?? jest.fn()
  const onTogglePreference = overrides.onTogglePreference ?? jest.fn()
  const onOpenPreferences = overrides.onOpenPreferences ?? jest.fn()

  const panel = createPanel(store, preferencesStore, onMarkRead, onTogglePreference, onOpenPreferences)
  return { panel, store, preferencesStore, onMarkRead, onTogglePreference, onOpenPreferences }
}

describe('createPanel', () => {
  it('shows an empty state when there are no notifications', () => {
    const { panel } = makePanel()
    expect(panel.textContent).toContain('No notifications yet')
  })

  it('renders one item per notification, newest first, using textContent (not HTML parsing)', () => {
    const { panel, store } = makePanel()

    store.add({ id: 'a', type: 't', title: 'First', body: 'Body A', createdAt: '2024-01-01' })
    store.add({ id: 'b', type: 't', title: 'Second', body: 'Body B', createdAt: '2024-01-02' })

    const items = panel.querySelectorAll('.nfy-item')
    expect(items).toHaveLength(2)
    expect(items[0]?.querySelector('.nfy-item-title')?.textContent).toBe('Second')
    expect(items[1]?.querySelector('.nfy-item-title')?.textContent).toBe('First')
  })

  it('does not interpret HTML in the title/body — a <script> tag renders as literal text', () => {
    const { panel, store } = makePanel()

    store.add({
      id: 'a',
      type: 't',
      title: '<img src=x onerror=alert(1)>',
      body: '<script>alert(1)</script>',
      createdAt: '2024-01-01',
    })

    expect(panel.querySelector('script')).toBeNull()
    expect(panel.querySelector('img')).toBeNull()
    expect(panel.querySelector('.nfy-item-title')?.textContent).toBe('<img src=x onerror=alert(1)>')
  })

  it('renders a safe http(s) actionUrl as a real link', () => {
    const { panel, store } = makePanel()

    store.add({
      id: 'a',
      type: 't',
      title: 'T',
      body: 'B',
      actionUrl: 'https://example.com/track',
      createdAt: '2024-01-01',
    })

    const link = panel.querySelector<HTMLAnchorElement>('.nfy-item-link')
    expect(link?.href).toBe('https://example.com/track')
    expect(link?.target).toBe('_blank')
    expect(link?.rel).toBe('noopener noreferrer')
  })

  it('drops a javascript: actionUrl instead of rendering it as a link', () => {
    const { panel, store } = makePanel()

    store.add({
      id: 'a',
      type: 't',
      title: 'T',
      body: 'B',
      actionUrl: 'javascript:alert(1)',
      createdAt: '2024-01-01',
    })

    expect(panel.querySelector('.nfy-item-link')).toBeNull()
  })

  it('calls onMarkRead when clicking an unread item, not when clicking an already-read one', () => {
    const { panel, store, onMarkRead } = makePanel()

    store.add({ id: 'a', type: 't', title: 'T', body: 'B', createdAt: '2024-01-01' })
    panel.querySelector<HTMLElement>('.nfy-item')?.click()
    expect(onMarkRead).toHaveBeenCalledWith('a')

    store.markRead('a')
    onMarkRead.mockClear()
    panel.querySelector<HTMLElement>('.nfy-item')?.click()
    expect(onMarkRead).not.toHaveBeenCalled()
  })

  it('re-renders automatically when the store changes after the panel was created', () => {
    const { panel, store } = makePanel()

    expect(panel.querySelectorAll('.nfy-item')).toHaveLength(0)
    store.add({ id: 'a', type: 't', title: 'T', body: 'B', createdAt: '2024-01-01' })
    expect(panel.querySelectorAll('.nfy-item')).toHaveLength(1)
  })

  describe('preferences toggle', () => {
    it('starts showing notifications, not preferences', () => {
      const { panel } = makePanel()
      expect(panel.querySelector('.nfy-panel-title')?.textContent).toBe('Notifications')
      expect(panel.querySelector('.nfy-prefs')).toBeNull()
    })

    it('switches to the preferences view on toggle click, and calls onOpenPreferences exactly then', () => {
      const { panel, onOpenPreferences } = makePanel()

      panel.querySelector<HTMLButtonElement>('.nfy-panel-toggle')!.click()

      expect(onOpenPreferences).toHaveBeenCalledTimes(1)
      expect(panel.querySelector('.nfy-panel-title')?.textContent).toBe('Preferences')
      expect(panel.querySelector('.nfy-prefs')).not.toBeNull()
      expect(panel.querySelectorAll('.nfy-prefs-row')).toHaveLength(2) // email, in-app — the only built channels
    })

    it('switches back to notifications on a second toggle click, without re-fetching', () => {
      const { panel, onOpenPreferences } = makePanel()
      const toggle = panel.querySelector<HTMLButtonElement>('.nfy-panel-toggle')!

      toggle.click()
      toggle.click()

      expect(onOpenPreferences).toHaveBeenCalledTimes(1)
      expect(panel.querySelector('.nfy-panel-title')?.textContent).toBe('Notifications')
      expect(panel.querySelector('.nfy-prefs')).toBeNull()
    })

    it('reflects the preferences store state and calls onTogglePreference with the flipped value', () => {
      const preferencesStore = new PreferencesStore()
      preferencesStore.setAll([{ notificationType: '*', channel: 'email', enabled: false }])
      const { panel, onTogglePreference } = makePanel({ preferencesStore })

      panel.querySelector<HTMLButtonElement>('.nfy-panel-toggle')!.click()

      const rows = panel.querySelectorAll<HTMLLabelElement>('.nfy-prefs-row')
      const emailRow = Array.from(rows).find((row) => row.textContent?.includes('Email'))!
      const checkbox = emailRow.querySelector<HTMLInputElement>('input[type="checkbox"]')!
      expect(checkbox.checked).toBe(false) // reflects the disabled rule already in the store

      checkbox.click()
      expect(onTogglePreference).toHaveBeenCalledWith('email', true)
    })
  })
})
