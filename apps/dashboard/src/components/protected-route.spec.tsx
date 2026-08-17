import { Routes, Route } from 'react-router-dom'
import { renderWithProviders, screen } from '@/test/render-with-providers'
import { setStoredAuth, clearStoredAuth } from '@/lib/auth-storage'
import { ProtectedRoute } from './protected-route'

function TestRoutes() {
  return (
    <Routes>
      <Route path="/connect" element={<div>Connect Page</div>} />
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<div>Protected Content</div>} />
      </Route>
    </Routes>
  )
}

describe('ProtectedRoute', () => {
  afterEach(() => {
    clearStoredAuth()
  })

  it('redirects to /connect when there is no stored auth', () => {
    clearStoredAuth()
    renderWithProviders(<TestRoutes />, { initialEntries: ['/'] })

    expect(screen.getByText('Connect Page')).toBeInTheDocument()
    expect(screen.queryByText('Protected Content')).not.toBeInTheDocument()
  })

  it('renders the protected route when auth is already stored', () => {
    setStoredAuth({ apiKey: 'nfy_test_x' })
    renderWithProviders(<TestRoutes />, { initialEntries: ['/'] })

    expect(screen.getByText('Protected Content')).toBeInTheDocument()
    expect(screen.queryByText('Connect Page')).not.toBeInTheDocument()
  })
})
