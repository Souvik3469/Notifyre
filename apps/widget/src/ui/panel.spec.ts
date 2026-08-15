import { NotificationStore } from '../store'
import { createPanel } from './panel'

describe('createPanel', () => {
  it('shows an empty state when there are no notifications', () => {
    const store = new NotificationStore()
    const panel = createPanel(store, jest.fn())

    expect(panel.textContent).toContain('No notifications yet')
  })

  it('renders one item per notification, newest first, using textContent (not HTML parsing)', () => {
    const store = new NotificationStore()
    const panel = createPanel(store, jest.fn())

    store.add({ id: 'a', type: 't', title: 'First', body: 'Body A', createdAt: '2024-01-01' })
    store.add({ id: 'b', type: 't', title: 'Second', body: 'Body B', createdAt: '2024-01-02' })

    const items = panel.querySelectorAll('.nfy-item')
    expect(items).toHaveLength(2)
    expect(items[0]?.querySelector('.nfy-item-title')?.textContent).toBe('Second')
    expect(items[1]?.querySelector('.nfy-item-title')?.textContent).toBe('First')
  })

  it('does not interpret HTML in the title/body — a <script> tag renders as literal text', () => {
    const store = new NotificationStore()
    const panel = createPanel(store, jest.fn())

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
    const store = new NotificationStore()
    const panel = createPanel(store, jest.fn())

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
    const store = new NotificationStore()
    const panel = createPanel(store, jest.fn())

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
    const store = new NotificationStore()
    const onMarkRead = jest.fn()
    const panel = createPanel(store, onMarkRead)

    store.add({ id: 'a', type: 't', title: 'T', body: 'B', createdAt: '2024-01-01' })
    panel.querySelector<HTMLElement>('.nfy-item')?.click()
    expect(onMarkRead).toHaveBeenCalledWith('a')

    store.markRead('a')
    onMarkRead.mockClear()
    panel.querySelector<HTMLElement>('.nfy-item')?.click()
    expect(onMarkRead).not.toHaveBeenCalled()
  })

  it('re-renders automatically when the store changes after the panel was created', () => {
    const store = new NotificationStore()
    const panel = createPanel(store, jest.fn())

    expect(panel.querySelectorAll('.nfy-item')).toHaveLength(0)
    store.add({ id: 'a', type: 't', title: 'T', body: 'B', createdAt: '2024-01-01' })
    expect(panel.querySelectorAll('.nfy-item')).toHaveLength(1)
  })
})
