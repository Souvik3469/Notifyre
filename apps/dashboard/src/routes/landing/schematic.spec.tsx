import { render, screen } from '@testing-library/react'
import { findOverflowingMonoLabels } from '@/test/svg-text-fit'
import { Schematic } from './schematic'

describe('Schematic', () => {
  it('describes the delivery path for anyone who cannot see the drawing', () => {
    render(<Schematic />)
    expect(screen.getByRole('img', { name: /queue|dedup|preference|deliver/i })).toBeInTheDocument()
  })

  it('annotates the three things that happen on the way', () => {
    const { container } = render(<Schematic />)
    const text = container.textContent ?? ''
    expect(text).toMatch(/returns before anything sends/i)
    expect(text).toMatch(/a repeat stops here/i)
    expect(text).toMatch(/asked before sending/i)
  })

  // Global constraint: nothing on the landing page is a measured figure, so
  // nothing on it is stated as one. The mockups carried "48 ms" and "p50";
  // this keeps them from coming back.
  it('states no measured figures', () => {
    const { container } = render(<Schematic />)
    expect(container.textContent ?? '').not.toMatch(/\d+\s*(ms|%)/i)
  })

  it('paints from CSS custom properties, never literal hex', () => {
    const { container } = render(<Schematic />)
    const offenders: string[] = []
    const svgs = Array.from(container.querySelectorAll('svg'))
    const nodes = svgs.flatMap((el) => [el, ...Array.from(el.querySelectorAll('*'))])
    nodes.forEach((node) => {
      for (const attr of ['fill', 'stroke', 'stop-color']) {
        const value = node.getAttribute(attr)
        if (value && /#[0-9a-fA-F]{3,8}\b/.test(value)) {
          offenders.push(`${node.nodeName}[${attr}="${value}"]`)
        }
      }
    })
    expect(offenders).toEqual([])
  })

  // Below the md breakpoint the horizontal drawing is unreadable, so the same
  // stages and annotations render as a stacked list instead.
  it('provides a stacked form for small screens', () => {
    const { container } = render(<Schematic />)
    expect(container.querySelector('[data-schematic="stacked"]')).not.toBeNull()
    expect(container.querySelector('[data-schematic="drawing"]')).not.toBeNull()
  })
})

describe('Schematic accessibility', () => {
  // Below md the drawing is display:none and therefore out of the accessibility
  // tree, so the stacked list is the ONLY form a screen-reader user on a phone
  // can reach. Hiding it too leaves them with the heading and nothing else.
  it('leaves the stacked form reachable by assistive technology', () => {
    const { container } = render(<Schematic />)
    const stacked = container.querySelector('[data-schematic="stacked"]')
    expect(stacked).not.toBeNull()
    expect(stacked!.getAttribute('aria-hidden')).toBeNull()
  })
})

// Guards SVG labels against silently overflowing their boxes — see the helper.
describe('Schematic text fits inside its boxes', () => {
  it('keeps every mono label inside its box', () => {
    const { container } = render(<Schematic />)
    const svg = container.querySelector('[data-schematic="drawing"] svg')!
    expect(findOverflowingMonoLabels(svg)).toEqual([])
  })
})
