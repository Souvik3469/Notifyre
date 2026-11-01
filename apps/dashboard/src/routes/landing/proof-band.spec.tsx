import { render, screen } from '@testing-library/react'
import { ProofBand } from './proof-band'

describe('ProofBand', () => {
  // The rows are illustrative, not production traffic. Anti-goal in the spec:
  // no fabricated records presented as real.
  it('labels the rows as example data', () => {
    render(<ProofBand />)
    expect(screen.getByText(/example data/i)).toBeInTheDocument()
  })

  it('shows the two rows that make the argument: a suppressed duplicate and a retry', () => {
    const { container } = render(<ProofBand />)
    const text = container.textContent ?? ''
    expect(text).toMatch(/suppressed/i)
    expect(text).toMatch(/retry/i)
  })

  it('uses synthetic recipient ids', () => {
    const { container } = render(<ProofBand />)
    expect(container.textContent ?? '').toMatch(/usr_/)
  })

  // Global constraint: no latency column, no totals, no uptime percentage.
  it('states no measured figures', () => {
    const { container } = render(<ProofBand />)
    expect(container.textContent ?? '').not.toMatch(/\d+\s*(ms|%)/i)
  })
})
