import { PreferencesStore } from './preferences-store'

describe('PreferencesStore', () => {
  it('defaults every channel to enabled when there are no rules yet', () => {
    const store = new PreferencesStore()
    expect(store.isChannelEnabled('email')).toBe(true)
    expect(store.isChannelEnabled('inapp')).toBe(true)
  })

  it('reflects a wildcard rule from setAll', () => {
    const store = new PreferencesStore()
    store.setAll([{ notificationType: '*', channel: 'email', enabled: false }])

    expect(store.isChannelEnabled('email')).toBe(false)
    expect(store.isChannelEnabled('inapp')).toBe(true) // untouched channel stays default-enabled
  })

  it('ignores non-wildcard rules for the channel-toggle view', () => {
    const store = new PreferencesStore()
    store.setAll([{ notificationType: 'order.shipped', channel: 'email', enabled: false }])

    expect(store.isChannelEnabled('email')).toBe(true) // only '*' rules drive the toggle
  })

  it('setChannelEnabled replaces just that channel\'s wildcard rule and returns the full list', () => {
    const store = new PreferencesStore()
    store.setAll([{ notificationType: '*', channel: 'email', enabled: false }])

    const updated = store.setChannelEnabled('inapp', false)

    expect(updated).toEqual(
      expect.arrayContaining([
        { notificationType: '*', channel: 'email', enabled: false },
        { notificationType: '*', channel: 'inapp', enabled: false },
      ]),
    )
    expect(updated).toHaveLength(2)
  })

  it('setChannelEnabled overwrites an existing rule for the same channel rather than duplicating it', () => {
    const store = new PreferencesStore()
    store.setAll([{ notificationType: '*', channel: 'email', enabled: false }])

    const updated = store.setChannelEnabled('email', true)

    expect(updated).toEqual([{ notificationType: '*', channel: 'email', enabled: true }])
  })

  it('notifies subscribers on setAll and setChannelEnabled', () => {
    const store = new PreferencesStore()
    const listener = jest.fn()
    store.subscribe(listener)

    store.setAll([])
    expect(listener).toHaveBeenCalledTimes(1)

    store.setChannelEnabled('email', false)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('unsubscribe stops further notifications', () => {
    const store = new PreferencesStore()
    const listener = jest.fn()
    const unsubscribe = store.subscribe(listener)

    unsubscribe()
    store.setAll([])

    expect(listener).not.toHaveBeenCalled()
  })
})
