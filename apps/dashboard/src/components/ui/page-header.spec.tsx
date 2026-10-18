import { render, screen } from '@testing-library/react'
import { PageHeader } from './page-header'
import { EmptyState } from './empty-state'
import { Skeleton, SkeletonRows } from './skeleton'

describe('PageHeader', () => {
  it('renders the page title as the page heading', () => {
    render(<PageHeader title="Notifications" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Notifications' })).toBeInTheDocument()
  })

  it('renders a description when given one', () => {
    render(<PageHeader title="Templates" description="Reusable message bodies." />)
    expect(screen.getByText('Reusable message bodies.')).toBeInTheDocument()
  })

  it('renders an action alongside the title', () => {
    render(<PageHeader title="Settings" action={<button>New API key</button>} />)
    expect(screen.getByRole('button', { name: 'New API key' })).toBeInTheDocument()
  })
})

describe('EmptyState', () => {
  // The design doc's writing guidance: an empty screen is an invitation to act,
  // not a shrug. Title plus a next step, never a bare grey sentence.
  it('states what is empty and what to do about it', () => {
    render(
      <EmptyState title="No notifications yet" description="Send one from your backend to see it here." />,
    )
    expect(screen.getByText('No notifications yet')).toBeInTheDocument()
    expect(screen.getByText('Send one from your backend to see it here.')).toBeInTheDocument()
  })

  it('can carry a primary action', () => {
    render(<EmptyState title="No templates yet" description="x" action={<button>New template</button>} />)
    expect(screen.getByRole('button', { name: 'New template' })).toBeInTheDocument()
  })
})

describe('Skeleton', () => {
  it('is announced as busy rather than as empty content', () => {
    render(<Skeleton />)
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true')
  })

  it('renders the requested number of placeholder rows', () => {
    const { container } = render(<SkeletonRows rows={4} />)
    expect(container.querySelectorAll('[data-skeleton-row]')).toHaveLength(4)
  })
})
