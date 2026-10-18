import { vi } from 'vitest'
import { renderWithProviders, screen } from '@/test/render-with-providers'
import { findOverflowingMonoLabels } from '@/test/svg-text-fit'
import { Hero } from './hero'

vi.mock('@/lib/api-client', () => ({
  apiClient: { get: vi.fn() },
  BASE_URL: '/api/v1',
}))

import { apiClient } from '@/lib/api-client'

function renderHero() {
  ;(apiClient.get as ReturnType<typeof vi.fn>).mockRejectedValue({
    isAxiosError: true,
    response: { status: 401 },
  })
  return renderWithProviders(<Hero />)
}

describe('Hero', () => {
  afterEach(() => vi.clearAllMocks())

  it('gives the fan-out drawing an accessible name', () => {
    renderHero()
    expect(screen.getByRole('img', { name: /channel|fan|rout/i })).toBeInTheDocument()
  })

  // The design supports light and dark. The mockup this was ported from used
  // literal hex (#3BE0FF on black), which would leave the artwork dark-themed on
  // a white page. Colours must come through CSS custom properties so one set of
  // shapes serves both themes.
  it('paints the drawing from CSS custom properties, never literal hex', () => {
    const { container } = renderHero()
    const svg = container.querySelector('svg')
    expect(svg).not.toBeNull()

    const offenders: string[] = []
    const nodes = [svg!, ...Array.from(svg!.querySelectorAll('*'))]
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

  // Global constraint: no latency, volume or percentage figures on the landing
  // page — nothing here is measured, so nothing here is claimed.
  it('states no measured figures', () => {
    const { container } = renderHero()
    expect(container.textContent ?? '').not.toMatch(/\d+\s*(ms|%)/i)
  })

  it('keeps every mono label inside its box', () => {
    const { container } = renderHero()
    expect(findOverflowingMonoLabels(container.querySelector('svg')!)).toEqual([])
  })
})
