import { render, screen } from '@testing-library/react'
import { AgentsSection } from './agents-section'

describe('AgentsSection', () => {
  it('is reachable from the nav anchor', () => {
    const { container } = render(<AgentsSection />)
    expect(container.querySelector('section#agents')).not.toBeNull()
  })

  // Same rule as the delivery log: an illustrative session is labelled as one.
  it('labels the session as an example', () => {
    render(<AgentsSection />)
    expect(screen.getByText(/^example$/i)).toBeInTheDocument()
  })

  it('names real tools from packages/mcp', () => {
    const { container } = render(<AgentsSection />)
    const text = container.textContent ?? ''
    expect(text).toMatch(/send_notification/)
    expect(text).toMatch(/get_notification/)
  })

  // The server runs on the user's machine; nothing here may suggest a hosted endpoint.
  it('does not claim a hosted MCP endpoint', () => {
    const { container } = render(<AgentsSection />)
    const text = container.textContent ?? ''
    expect(text).toMatch(/locally/i)
    expect(text).not.toMatch(/https?:\/\//)
  })
})
