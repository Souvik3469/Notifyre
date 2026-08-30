import { Routes, Route } from 'react-router-dom'
import { vi } from 'vitest'
import { renderWithProviders, screen } from '@/test/render-with-providers'
import { LoginPage } from './login-page'

vi.mock('@/lib/api-client', () => ({
  apiClient: { get: vi.fn() },
  BASE_URL: '/api/v1',
}))

import { apiClient } from '@/lib/api-client'

function TestRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/notifications" element={<div>Notifications Page</div>} />
    </Routes>
  )
}

// Regression coverage: an already-authenticated visit to /login (back button after logging in,
// a stale bookmark, a second tab) previously still rendered the login form — looking like the
// earlier login hadn't taken effect, the same failure mode as the Google-callback redirect bug.
describe('LoginPage', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('renders the login form when logged out', async () => {
    ;(apiClient.get as ReturnType<typeof vi.fn>).mockRejectedValue({
      isAxiosError: true,
      response: { status: 401 },
    })
    renderWithProviders(<TestRoutes />, { initialEntries: ['/login'] })

    const loginButtons = await screen.findAllByRole('button', { name: 'Log in' })
    expect(loginButtons.some((button) => button.getAttribute('type') === 'submit')).toBe(true)
  })

  it('redirects to /notifications instead of showing the form when already logged in', async () => {
    ;(apiClient.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: {
        user: { id: 'u1', email: 'a@b.com', name: 'A', emailVerified: true },
        project: { id: 'p1', name: 'P', mode: 'test' },
        projects: [{ id: 'p1', name: 'P', mode: 'test' }],
      },
    })
    renderWithProviders(<TestRoutes />, { initialEntries: ['/login'] })

    expect(await screen.findByText('Notifications Page')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log in' })).not.toBeInTheDocument()
  })
})
