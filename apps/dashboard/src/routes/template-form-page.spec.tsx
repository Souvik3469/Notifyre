import { DARK_TOKENS, LIGHT_TOKENS } from '@/lib/tokens'
import { PREVIEW_COLORS } from './template-form-page'

// The preview paints its own surface from literal hex rather than CSS tokens,
// so a class-level sweep cannot see it drifting. Before this test it still held
// the pre-redesign slate palette, rendering as a slate-blue panel inside a
// near-black card.
describe('template preview colours', () => {
  it('matches the dark surface and foreground tokens', () => {
    expect(PREVIEW_COLORS.dark.background.toLowerCase()).toBe(DARK_TOKENS.surface.toLowerCase())
    expect(PREVIEW_COLORS.dark.foreground.toLowerCase()).toBe(DARK_TOKENS.foreground.toLowerCase())
  })

  it('matches the light background and foreground tokens', () => {
    expect(PREVIEW_COLORS.light.background.toLowerCase()).toBe(LIGHT_TOKENS.background.toLowerCase())
    expect(PREVIEW_COLORS.light.foreground.toLowerCase()).toBe(LIGHT_TOKENS.foreground.toLowerCase())
  })
})
