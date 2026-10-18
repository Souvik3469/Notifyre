import { vi } from 'vitest'
import { renderWithProviders, screen, waitFor } from '@/test/render-with-providers'
import { AnalyticsPage } from './analytics-page'

vi.mock('@/lib/api-client', () => ({
  apiClient: { get: vi.fn() },
  BASE_URL: '/api/v1',
}))

import { apiClient } from '@/lib/api-client'

const TOTALS = { sent: 120, delivered: 118, failed: 2, deliveryRate: 0.9833 }

function mockAnalytics(byChannel: Record<string, { sent: number; delivered: number; failed: number }>) {
  ;(apiClient.get as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
    if (url === '/analytics/overview') {
      return Promise.resolve({
        data: { period: { from: '', to: '' }, totals: TOTALS, byChannel },
      })
    }
    if (url === '/analytics/timeseries') {
      return Promise.resolve({ data: { granularity: 'day', series: [] } })
    }
    return Promise.reject({ isAxiosError: true, response: { status: 401 } })
  })
}

describe('AnalyticsPage', () => {
  afterEach(() => vi.clearAllMocks())

  it('renders the headline totals', async () => {
    mockAnalytics({ email: { sent: 80, delivered: 79, failed: 1 } })
    renderWithProviders(<AnalyticsPage />)

    expect(await screen.findByText('120')).toBeInTheDocument()
    expect(screen.getByText('118')).toBeInTheDocument()
  })

  it('breaks delivery down by channel', async () => {
    mockAnalytics({
      email: { sent: 80, delivered: 79, failed: 1 },
      inapp: { sent: 40, delivered: 39, failed: 1 },
    })
    renderWithProviders(<AnalyticsPage />)

    expect(await screen.findByText('email')).toBeInTheDocument()
    expect(screen.getByText('inapp')).toBeInTheDocument()
  })

  // A brand-new project has sent nothing. The breakdown must say so rather than
  // render an empty frame or divide by zero.
  it('shows an empty state instead of NaN when no channel has traffic', async () => {
    mockAnalytics({})
    renderWithProviders(<AnalyticsPage />)

    expect(await screen.findByText(/no channel activity yet/i)).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText(/NaN/)).not.toBeInTheDocument()
    })
  })

  it('handles a single channel without dividing by zero', async () => {
    mockAnalytics({ email: { sent: 0, delivered: 0, failed: 0 } })
    renderWithProviders(<AnalyticsPage />)

    expect(await screen.findByText('email')).toBeInTheDocument()
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument()
  })
})
