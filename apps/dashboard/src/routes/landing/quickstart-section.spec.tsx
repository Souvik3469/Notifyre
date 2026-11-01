import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QuickstartSection } from './quickstart-section'

function renderSection() {
  return render(
    <MemoryRouter>
      <QuickstartSection />
    </MemoryRouter>,
  )
}

function code(): string {
  return document.querySelector('#quickstart-panel pre')?.textContent ?? ''
}

/** Visit every step and every snippet tab, collecting each code sample shown. */
function allSnippets(): string[] {
  renderSection()
  const seen: string[] = []
  for (const step of screen.getAllByRole('tab', { name: /^\d\d/ })) {
    fireEvent.click(step)
    const panel = screen.getByRole('tabpanel')
    for (const tab of panel.querySelectorAll<HTMLElement>('[role="tab"]')) {
      fireEvent.click(tab)
      seen.push(code())
    }
  }
  return seen
}

describe('QuickstartSection', () => {
  it('is reachable from the nav anchor', () => {
    const { container } = renderSection()
    expect(container.querySelector('section#quickstart')).not.toBeNull()
  })

  it('opens on the first step and switches the example when another step is picked', () => {
    renderSection()
    expect(code()).toMatch(/NOTIFYRE_API_KEY=/)

    fireEvent.click(screen.getByRole('tab', { name: /send a notification/i }))
    expect(code()).toMatch(/notifications\.send/)

    fireEvent.click(screen.getByRole('tab', { name: /curl/i }))
    expect(code()).toMatch(/curl -X POST/)
  })

  it('moves between steps with the arrow keys', () => {
    renderSection()
    const first = screen.getByRole('tab', { name: /get an api key/i })
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    expect(screen.getByRole('tab', { name: /send a notification/i })).toHaveAttribute('aria-selected', 'true')
  })

  // The snippets are documentation: they must match the real SDK and API.
  it('uses the SDK constructor as it actually is', () => {
    const snippets = allSnippets().join('\n')
    expect(snippets).toMatch(/new Notifyre\(process\.env\.NOTIFYRE_API_KEY\)/)
    expect(snippets).not.toMatch(/new Notifyre\(\{/)
  })

  it('gives every send the idempotency key the API requires', () => {
    const sends = allSnippets().filter((s) => /notifications\.send|POST .*\/notifications/.test(s))
    expect(sends.length).toBeGreaterThan(0)
    for (const s of sends) expect(s).toMatch(/idempotencyKey/)
  })

  // An explicit channel list bypasses preference routing — no example may teach that.
  it('never passes a channels override', () => {
    for (const s of allSnippets()) expect(s).not.toMatch(/channels\s*:|"channels"/)
  })
})
