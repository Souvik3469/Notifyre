import { vi } from 'vitest'
import { renderWithProviders, screen } from '@/test/render-with-providers'
import { NotificationsPage } from './notifications-page'

vi.mock('@/lib/api-client', () => ({
  apiClient: { get: vi.fn() },
  BASE_URL: '/api/v1',
}))

import { apiClient } from '@/lib/api-client'

function notification(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ntf_1',
    userId: 'usr_8f2a91',
    type: 'order.shipped',
    channels: ['email'],
    status: 'delivered',
    createdAt: '2026-10-18T14:02:11.000Z',
    ...overrides,
  }
}

function mockList(data: unknown[]) {
  ;(apiClient.get as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
    if (url === '/notifications') return Promise.resolve({ data: { data } })
    return Promise.reject({ isAxiosError: true, response: { status: 401 } })
  })
}

describe('NotificationsPage', () => {
  afterEach(() => vi.clearAllMocks())

  it('lists notifications with their type and status', async () => {
    mockList([notification()])
    renderWithProviders(<NotificationsPage />)

    expect(await screen.findByText('order.shipped')).toBeInTheDocument()
    expect(screen.getByText('delivered')).toBeInTheDocument()
  })

  it('invites the first send when there is nothing to show', async () => {
    mockList([])
    renderWithProviders(<NotificationsPage />)

    expect(await screen.findByText(/no notifications yet/i)).toBeInTheDocument()
  })

  // The API's status set can grow ahead of the dashboard. An operator needs to
  // see the unfamiliar value, not an empty cell — and certainly not a crash
  // that takes the whole table down.
  it('renders a status it does not recognise instead of blanking the cell', async () => {
    mockList([notification({ status: 'teleported' })])
    renderWithProviders(<NotificationsPage />)

    expect(await screen.findByText('teleported')).toBeInTheDocument()
  })
})
