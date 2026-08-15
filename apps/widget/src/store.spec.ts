import { NotificationStore } from './store'
import type { IncomingNotificationEvent } from './types'

function makeEvent(overrides: Partial<IncomingNotificationEvent> = {}): IncomingNotificationEvent {
  return {
    id: 'notif_1',
    type: 'order.shipped',
    title: 'Shipped',
    body: 'On its way',
    createdAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('NotificationStore', () => {
  it('starts empty with zero unread', () => {
    const store = new NotificationStore()
    expect(store.getAll()).toEqual([])
    expect(store.getUnreadCount()).toBe(0)
  })

  it('adds a notification as unread, newest first', () => {
    const store = new NotificationStore()
    store.add(makeEvent({ id: 'a' }))
    store.add(makeEvent({ id: 'b' }))

    expect(store.getAll().map((n) => n.id)).toEqual(['b', 'a'])
    expect(store.getAll().every((n) => n.read === false)).toBe(true)
    expect(store.getUnreadCount()).toBe(2)
  })

  it('markRead flips only the targeted notification', () => {
    const store = new NotificationStore()
    store.add(makeEvent({ id: 'a' }))
    store.add(makeEvent({ id: 'b' }))

    store.markRead('a')

    const [b, a] = store.getAll()
    expect(a?.read).toBe(true)
    expect(b?.read).toBe(false)
    expect(store.getUnreadCount()).toBe(1)
  })

  it('markRead on an unknown id is a harmless no-op', () => {
    const store = new NotificationStore()
    store.add(makeEvent({ id: 'a' }))

    expect(() => store.markRead('does-not-exist')).not.toThrow()
    expect(store.getUnreadCount()).toBe(1)
  })

  it('notifies subscribers on add and on markRead', () => {
    const store = new NotificationStore()
    const listener = jest.fn()
    store.subscribe(listener)

    store.add(makeEvent())
    expect(listener).toHaveBeenCalledTimes(1)

    store.markRead('notif_1')
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('unsubscribe stops further notifications', () => {
    const store = new NotificationStore()
    const listener = jest.fn()
    const unsubscribe = store.subscribe(listener)

    unsubscribe()
    store.add(makeEvent())

    expect(listener).not.toHaveBeenCalled()
  })
})
