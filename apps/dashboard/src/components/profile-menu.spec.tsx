import { vi } from 'vitest'
import { renderWithProviders, screen, waitFor, fireEvent } from '@/test/render-with-providers'
import { ProfileMenu } from './profile-menu'

vi.mock('@/lib/api-client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}))

import { apiClient } from '@/lib/api-client'

describe('ProfileMenu', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('renders nothing while logged out', async () => {
    ;(apiClient.get as ReturnType<typeof vi.fn>).mockRejectedValue({
      isAxiosError: true,
      response: { status: 401 },
    })
    renderWithProviders(<ProfileMenu />)

    await waitFor(() => expect(apiClient.get).toHaveBeenCalled())
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows initials and reveals name/email/logout once open', async () => {
    ;(apiClient.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: {
        user: { id: 'u1', email: 'jane@example.com', name: 'Jane Developer', emailVerified: true },
        project: null,
        projects: [],
      },
    })
    renderWithProviders(<ProfileMenu />)

    const trigger = await screen.findByRole('button', { name: /Jane Developer/i })
    expect(screen.queryByText('jane@example.com')).not.toBeInTheDocument()

    fireEvent.click(trigger)

    expect(screen.getByText('jane@example.com')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /Log out/i })).toBeInTheDocument()
  })

  it('calls the logout endpoint when "Log out" is clicked', async () => {
    ;(apiClient.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: {
        user: { id: 'u1', email: 'jane@example.com', name: 'Jane Developer', emailVerified: true },
        project: null,
        projects: [],
      },
    })
    ;(apiClient.post as ReturnType<typeof vi.fn>).mockResolvedValue({ data: undefined })
    renderWithProviders(<ProfileMenu />)

    const trigger = await screen.findByRole('button', { name: /Jane Developer/i })
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('menuitem', { name: /Log out/i }))

    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/auth/logout'))
  })
})
