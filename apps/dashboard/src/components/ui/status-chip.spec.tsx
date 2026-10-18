import { render, screen } from '@testing-library/react'
import { StatusChip } from './status-chip'

describe('StatusChip', () => {
  it('renders a known delivery state', () => {
    render(<StatusChip status="delivered" />)
    expect(screen.getByText('delivered')).toBeInTheDocument()
  })

  it('renders each of the known states without falling back', () => {
    const known = ['queued', 'sending', 'delivered', 'failed', 'partially_delivered', 'retrying']
    for (const status of known) {
      const { unmount } = render(<StatusChip status={status} />)
      expect(screen.getByText(status)).toBeInTheDocument()
      unmount()
    }
  })

  // The API's status set can grow ahead of the dashboard. An unmapped value must
  // still render its own text — a blank cell tells the operator nothing, and a
  // crash takes the whole notifications table with it.
  it('renders an unknown status as its own text instead of blank', () => {
    render(<StatusChip status="teleported" />)
    expect(screen.getByText('teleported')).toBeInTheDocument()
  })

  it('does not throw on an empty status', () => {
    expect(() => render(<StatusChip status="" />)).not.toThrow()
  })

  // 'retrying' is used by the landing proof band. Falling back to neutral would
  // paint an in-flight retry the same grey as a suppressed duplicate.
  it('gives a retry in flight the in-progress colour, not neutral', () => {
    render(<StatusChip status="retrying" />)
    expect(screen.getByText('retrying').className).toContain('state-sending')
  })

  it('passes through an extra className', () => {
    render(<StatusChip status="delivered" className="test-hook" />)
    expect(screen.getByText('delivered').closest('.test-hook')).not.toBeNull()
  })
})
