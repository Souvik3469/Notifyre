import { initNotifyre } from './index'

const onHandlers: Record<string, (payload: unknown) => void> = {}
const mockSocket = {
  on: jest.fn((event: string, handler: (payload: unknown) => void) => {
    onHandlers[event] = handler
  }),
  emit: jest.fn(),
}

jest.mock('socket.io-client', () => ({
  io: () => mockSocket,
}))

describe('initNotifyre', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    document.head.innerHTML = ''
    jest.clearAllMocks()
    for (const key of Object.keys(onHandlers)) delete onHandlers[key]
  })

  it('mounts the bell + panel onto the page', () => {
    initNotifyre({ userId: 'usr_1', token: 't', wsUrl: 'http://localhost:3001' })

    expect(document.querySelector('.nfy-widget')).not.toBeNull()
    expect(document.querySelector('.nfy-bell-button')).not.toBeNull()
    expect(document.querySelector('.nfy-panel')).not.toBeNull()
  })

  it('injects the stylesheet exactly once, even across repeat init calls', () => {
    initNotifyre({ userId: 'usr_1', token: 't' })
    initNotifyre({ userId: 'usr_1', token: 't' })

    expect(document.querySelectorAll('#nfy-widget-styles')).toHaveLength(1)
  })

  it('toggles the panel open/closed on bell click', () => {
    initNotifyre({ userId: 'usr_1', token: 't' })
    const bell = document.querySelector<HTMLButtonElement>('.nfy-bell-button')!
    const panel = document.querySelector<HTMLDivElement>('.nfy-panel')!

    expect(panel.hidden).toBe(true)
    bell.click()
    expect(panel.hidden).toBe(false)
    bell.click()
    expect(panel.hidden).toBe(true)
  })

  it('shows the unread badge and count when a notification arrives over the socket', () => {
    initNotifyre({ userId: 'usr_1', token: 't' })
    const badge = document.querySelector<HTMLSpanElement>('.nfy-badge')!
    expect(badge.hidden).toBe(true)

    onHandlers['notification']?.({
      id: 'n1',
      type: 'order.shipped',
      title: 'Shipped',
      body: 'On its way',
      createdAt: '2024-01-01',
    })

    expect(badge.hidden).toBe(false)
    expect(badge.textContent).toBe('1')
  })

  it('clicking an item emits mark_read over the socket and clears the badge', () => {
    initNotifyre({ userId: 'usr_1', token: 't' })

    onHandlers['notification']?.({
      id: 'n1',
      type: 'order.shipped',
      title: 'Shipped',
      body: 'On its way',
      createdAt: '2024-01-01',
    })

    document.querySelector<HTMLElement>('.nfy-item')!.click()

    expect(mockSocket.emit).toHaveBeenCalledWith('mark_read', { notificationId: 'n1' })
    expect(document.querySelector<HTMLSpanElement>('.nfy-badge')!.hidden).toBe(true)
  })

  it('emits get_preferences the first time the preferences view is opened', () => {
    initNotifyre({ userId: 'usr_1', token: 't' })

    document.querySelector<HTMLButtonElement>('.nfy-panel-toggle')!.click()

    expect(mockSocket.emit).toHaveBeenCalledWith('get_preferences')
  })

  it('reflects a "preferences" socket event in the preferences view checkboxes', () => {
    initNotifyre({ userId: 'usr_1', token: 't' })
    document.querySelector<HTMLButtonElement>('.nfy-panel-toggle')!.click()

    onHandlers['preferences']?.({
      preferences: [{ notificationType: '*', channel: 'email', enabled: false }],
    })

    const rows = document.querySelectorAll<HTMLLabelElement>('.nfy-prefs-row')
    const emailRow = Array.from(rows).find((row) => row.textContent?.includes('Email'))!
    expect(emailRow.querySelector<HTMLInputElement>('input')!.checked).toBe(false)
  })

  it('toggling a channel checkbox emits set_preferences with the full updated list', () => {
    initNotifyre({ userId: 'usr_1', token: 't' })
    document.querySelector<HTMLButtonElement>('.nfy-panel-toggle')!.click()
    mockSocket.emit.mockClear()

    const rows = document.querySelectorAll<HTMLLabelElement>('.nfy-prefs-row')
    const emailRow = Array.from(rows).find((row) => row.textContent?.includes('Email'))!
    const checkbox = emailRow.querySelector<HTMLInputElement>('input')!
    checkbox.click()

    expect(mockSocket.emit).toHaveBeenCalledWith('set_preferences', {
      preferences: [{ notificationType: '*', channel: 'email', enabled: false }],
    })
  })
})
