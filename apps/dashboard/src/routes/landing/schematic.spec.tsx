import { render, screen } from '@testing-library/react'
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
    container.querySelectorAll('svg *').forEach((node) => {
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
