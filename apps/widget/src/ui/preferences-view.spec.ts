import { PreferencesStore } from '../preferences-store'
import { createPreferencesView } from './preferences-view'

describe('createPreferencesView', () => {
  it('renders one row per built channel (email, in-app), all enabled by default', () => {
    const store = new PreferencesStore()
    const view = createPreferencesView(store, jest.fn())

    const rows = view.querySelectorAll<HTMLInputElement>('.nfy-prefs-row input')
    expect(rows).toHaveLength(2)
    expect(Array.from(rows).every((checkbox) => checkbox.checked)).toBe(true)
  })

  it('does not render a row for push or sms — no provider exists for either yet', () => {
    const store = new PreferencesStore()
    const view = createPreferencesView(store, jest.fn())

    expect(view.textContent).not.toContain('Push')
    expect(view.textContent).not.toContain('SMS')
  })

  it('reflects a disabled channel from the store', () => {
    const store = new PreferencesStore()
    store.setAll([{ notificationType: '*', channel: 'email', enabled: false }])
    const view = createPreferencesView(store, jest.fn())

    const rows = view.querySelectorAll<HTMLLabelElement>('.nfy-prefs-row')
    const emailRow = Array.from(rows).find((row) => row.textContent?.includes('Email'))!
    expect(emailRow.querySelector<HTMLInputElement>('input')!.checked).toBe(false)
  })

  it('calls onToggle with the channel and new checked state', () => {
    const store = new PreferencesStore()
    const onToggle = jest.fn()
    const view = createPreferencesView(store, onToggle)

    const rows = view.querySelectorAll<HTMLLabelElement>('.nfy-prefs-row')
    const inappRow = Array.from(rows).find((row) => row.textContent?.includes('In-app'))!
    inappRow.querySelector<HTMLInputElement>('input')!.click()

    expect(onToggle).toHaveBeenCalledWith('inapp', false)
  })

  it('re-renders when the store changes after the view was created', () => {
    const store = new PreferencesStore()
    const view = createPreferencesView(store, jest.fn())

    const emailRowBefore = Array.from(view.querySelectorAll<HTMLLabelElement>('.nfy-prefs-row')).find(
      (row) => row.textContent?.includes('Email'),
    )!
    expect(emailRowBefore.querySelector<HTMLInputElement>('input')!.checked).toBe(true)

    store.setAll([{ notificationType: '*', channel: 'email', enabled: false }])

    const emailRowAfter = Array.from(view.querySelectorAll<HTMLLabelElement>('.nfy-prefs-row')).find(
      (row) => row.textContent?.includes('Email'),
    )!
    expect(emailRowAfter.querySelector<HTMLInputElement>('input')!.checked).toBe(false)
  })
})
