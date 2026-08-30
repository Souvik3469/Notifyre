import { vi } from 'vitest'
import { renderWithProviders, screen } from '@/test/render-with-providers'
import { ThemeProvider } from '@/hooks/use-theme'
import { LandingPage } from './landing-page'

function renderLandingPage() {
  return renderWithProviders(
    <ThemeProvider>
      <LandingPage />
    </ThemeProvider>,
  )
}

vi.mock('@/lib/api-client', () => ({
  apiClient: { get: vi.fn() },
  BASE_URL: '/api/v1',
}))

import { apiClient } from '@/lib/api-client'

// Regression coverage: a logged-in visitor landing on "/" (e.g. by clicking the "Notifyre" logo
// from inside the app, or via a stale redirect after login) previously still saw "Log in"/"Get
// started" — CTAs that looked broken or ignored the fact a session already existed. "/" always
// renders this page now (see App.tsx), so the page itself must reflect real auth state rather
// than assuming every visitor is logged out.
describe('LandingPage', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('shows "Log in" / "Get started" when logged out', async () => {
    ;(apiClient.get as ReturnType<typeof vi.fn>).mockRejectedValue({
      isAxiosError: true,
      response: { status: 401 },
    })
    renderLandingPage()

    const loginLink = await screen.findByRole('link', { name: 'Log in' })
    expect(loginLink).toHaveAttribute('href', '/login')
    expect(screen.queryByRole('link', { name: /go to dashboard/i })).not.toBeInTheDocument()
  })

  it('shows "Go to dashboard" (not "Log in") when already logged in', async () => {
    ;(apiClient.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: {
        user: { id: 'u1', email: 'a@b.com', name: 'A', emailVerified: true },
        project: { id: 'p1', name: 'P', mode: 'test' },
        projects: [{ id: 'p1', name: 'P', mode: 'test' }],
      },
    })
    renderLandingPage()

    const dashboardLinks = await screen.findAllByRole('link', { name: /go to dashboard/i })
    expect(dashboardLinks.length).toBeGreaterThan(0)
    dashboardLinks.forEach((link) => expect(link).toHaveAttribute('href', '/notifications'))
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Get started' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /get started free/i })).not.toBeInTheDocument()
  })
})
