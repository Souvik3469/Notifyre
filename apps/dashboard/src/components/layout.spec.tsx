import { vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { renderWithProviders, screen, within } from '@/test/render-with-providers'
import { ThemeProvider } from '@/hooks/use-theme'
import { Layout } from './layout'

vi.mock('@/lib/api-client', () => ({
  apiClient: { get: vi.fn() },
  BASE_URL: '/api/v1',
}))

import { apiClient } from '@/lib/api-client'

function renderLayout() {
  ;(apiClient.get as ReturnType<typeof vi.fn>).mockResolvedValue({
    data: {
      user: { id: 'u1', email: 'a@b.com', name: 'A', emailVerified: true },
      project: { id: 'p1', name: 'P', mode: 'test' },
      projects: [{ id: 'p1', name: 'P', mode: 'test' }],
    },
  })
  return renderWithProviders(
    <ThemeProvider>
      <Layout />
    </ThemeProvider>,
  )
}

describe('Layout', () => {
  afterEach(() => vi.clearAllMocks())

  it('exposes the primary sections as a labelled navigation landmark', async () => {
    renderLayout()
    const nav = await screen.findByRole('navigation', { name: /sections/i })
    for (const label of ['Notifications', 'Templates', 'Preferences', 'Analytics', 'Settings']) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument()
    }
  })

  // The old top bar put five links in a non-wrapping flex row, so they ran off
  // the side of a phone with no way to reach them. The sidebar is off-canvas on
  // small screens and needs a control that opens it.
  it('gives small screens a control to open the navigation', async () => {
    renderLayout()
    expect(await screen.findByRole('button', { name: /menu|navigation/i })).toBeInTheDocument()
  })

  it('opens and closes the navigation on small screens', async () => {
    const user = userEvent.setup()
    renderLayout()

    const toggle = await screen.findByRole('button', { name: /menu|navigation/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  // A transform does not remove anything from the tab order. Hidden purely with
  // -translate-x-full, the closed drawer leaves six links focusable off-screen:
  // a keyboard user tabs into them with the focus ring invisible.
  it('takes the closed drawer out of the tab order', async () => {
    renderLayout()
    const nav = await screen.findByRole('navigation', { name: /sections/i })
    expect(nav).toHaveAttribute('inert')
  })

  it('puts the drawer back in the tab order when open', async () => {
    const user = userEvent.setup()
    renderLayout()
    await user.click(await screen.findByRole('button', { name: /menu|navigation/i }))
    expect(screen.getByRole('navigation', { name: /sections/i })).not.toHaveAttribute('inert')
  })

  it('closes on Escape and returns focus to the toggle', async () => {
    const user = userEvent.setup()
    renderLayout()

    const toggle = await screen.findByRole('button', { name: /menu|navigation/i })
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    await user.keyboard('{Escape}')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()
  })
})
