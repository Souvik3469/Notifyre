import { Routes, Route } from 'react-router-dom'
import { vi } from 'vitest'
import { renderWithProviders, screen, waitFor } from '@/test/render-with-providers'
import { ProtectedRoute } from './protected-route'

vi.mock('@/lib/api-client', () => ({
  apiClient: { get: vi.fn() },
}))

import { apiClient } from '@/lib/api-client'

function TestRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<div>Login Page</div>} />
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<div>Protected Content</div>} />
      </Route>
    </Routes>
  )
}

describe('ProtectedRoute', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('redirects to /login when there is no active session', async () => {
    ;(apiClient.get as ReturnType<typeof vi.fn>).mockRejectedValue({
      isAxiosError: true,
      response: { status: 401 },
    })
    renderWithProviders(<TestRoutes />, { initialEntries: ['/'] })

    await waitFor(() => expect(screen.getByText('Login Page')).toBeInTheDocument())
    expect(screen.queryByText('Protected Content')).not.toBeInTheDocument()
  })

  it('renders the protected route when a session is active', async () => {
    ;(apiClient.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: {
        user: { id: 'u1', email: 'a@b.com', name: 'A', emailVerified: false },
        project: null,
        projects: [],
      },
    })
    renderWithProviders(<TestRoutes />, { initialEntries: ['/'] })

    await waitFor(() => expect(screen.getByText('Protected Content')).toBeInTheDocument())
    expect(screen.queryByText('Login Page')).not.toBeInTheDocument()
  })
})
