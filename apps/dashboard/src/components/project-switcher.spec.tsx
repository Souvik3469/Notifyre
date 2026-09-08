import { vi } from 'vitest'
import { renderWithProviders, screen, waitFor, fireEvent } from '@/test/render-with-providers'
import { ProjectSwitcher } from './project-switcher'

vi.mock('@/lib/api-client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
  BASE_URL: '/api/v1',
}))

import { apiClient } from '@/lib/api-client'

const PROJECT = { id: 'p1', name: 'First Project', mode: 'test' }

function mockLoggedIn() {
  ;(apiClient.get as ReturnType<typeof vi.fn>).mockResolvedValue({
    data: {
      user: { id: 'u1', email: 'a@b.com', name: 'A', emailVerified: true },
      project: PROJECT,
      projects: [PROJECT],
    },
  })
}

// Regression coverage: the create form used to render inline, as a sibling of the project
// <select> in the nav header — clicking "New" grew the whole utility group by an input plus two
// buttons (plus an error message on failure), overflowing the right edge of the header. It's an
// anchored popover now, so the header's own width can't change with this component's state.
describe('ProjectSwitcher', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('renders only the switcher and a "New" button until asked to create', async () => {
    mockLoggedIn()
    renderWithProviders(<ProjectSwitcher />)

    expect(await screen.findByRole('combobox', { name: 'Active project' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /new/i })).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Project name')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create' })).not.toBeInTheDocument()
  })

  it('reveals the create form in a popover on click, and closes it again on Escape', async () => {
    mockLoggedIn()
    renderWithProviders(<ProjectSwitcher />)

    const newButton = await screen.findByRole('button', { name: /new/i })
    fireEvent.click(newButton)

    expect(screen.getByPlaceholderText('Project name')).toBeInTheDocument()
    expect(newButton).toHaveAttribute('aria-expanded', 'true')

    fireEvent.keyDown(document, { key: 'Escape' })

    await waitFor(() =>
      expect(screen.queryByPlaceholderText('Project name')).not.toBeInTheDocument(),
    )
  })

  it('creates the project, switches to it, and closes the popover', async () => {
    mockLoggedIn()
    const created = { id: 'p2', name: 'Second Project', mode: 'test' }
    ;(apiClient.post as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (url === '/projects') {
        return Promise.resolve({ data: { project: created, apiKey: { key: 'nfy_test_x' } } })
      }
      return Promise.resolve({
        data: {
          user: { id: 'u1', email: 'a@b.com', name: 'A', emailVerified: true },
          project: created,
          projects: [PROJECT, created],
        },
      })
    })
    renderWithProviders(<ProjectSwitcher />)

    fireEvent.click(await screen.findByRole('button', { name: /new/i }))
    fireEvent.change(screen.getByPlaceholderText('Project name'), {
      target: { value: 'Second Project' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() =>
      expect(apiClient.post).toHaveBeenCalledWith('/projects', { name: 'Second Project' }),
    )
    await waitFor(() =>
      expect(apiClient.post).toHaveBeenCalledWith('/auth/switch-project', { projectId: 'p2' }),
    )
    await waitFor(() =>
      expect(screen.queryByPlaceholderText('Project name')).not.toBeInTheDocument(),
    )
  })
})
