import { contrastRatio } from './contrast'
import { DARK_TOKENS, LIGHT_TOKENS, type TokenName } from './tokens'

describe('contrastRatio', () => {
  it('returns 21 for black on white', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1)
  })

  it('returns 1 for a colour against itself', () => {
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5)
  })

  it('is symmetric', () => {
    expect(contrastRatio('#3BE0FF', '#000000')).toBeCloseTo(contrastRatio('#000000', '#3BE0FF'), 5)
  })

  it('expands three-digit hex', () => {
    expect(contrastRatio('#fff', '#000')).toBeCloseTo(21, 1)
  })
})

// The design spec requires WCAG AA in BOTH themes, verified independently:
// passing in dark says nothing about light. #3BE0FF on white is ~1.7:1, so a
// naive token swap ships a broken light theme. This table is the gate.
const THEMES: [string, Record<TokenName, string>][] = [
  ['dark', DARK_TOKENS],
  ['light', LIGHT_TOKENS],
]

const STATE_TOKENS: TokenName[] = ['stateQueued', 'stateSending', 'stateDelivered', 'stateFailed']
const CHANNEL_TOKENS: TokenName[] = ['channelEmail', 'channelInapp', 'channelDigest']

describe.each(THEMES)('%s theme contrast', (_name, t) => {
  it('body text on background reaches 4.5:1', () => {
    expect(contrastRatio(t.foreground, t.background)).toBeGreaterThanOrEqual(4.5)
  })

  it('body text on surface reaches 4.5:1', () => {
    expect(contrastRatio(t.foreground, t.surface)).toBeGreaterThanOrEqual(4.5)
  })

  it('muted text on background reaches 4.5:1', () => {
    expect(contrastRatio(t.mutedForeground, t.background)).toBeGreaterThanOrEqual(4.5)
  })

  it('muted text on surface reaches 4.5:1', () => {
    expect(contrastRatio(t.mutedForeground, t.surface)).toBeGreaterThanOrEqual(4.5)
  })

  it('accent reaches 3:1 against background', () => {
    expect(contrastRatio(t.accent, t.background)).toBeGreaterThanOrEqual(3)
  })

  it('accent foreground reaches 4.5:1 against accent', () => {
    expect(contrastRatio(t.accentForeground, t.accent)).toBeGreaterThanOrEqual(4.5)
  })

  // Two border tokens, two bars. `border` is a decorative hairline separating
  // panels — WCAG sets no ratio for that, it only has to be visible. `borderStrong`
  // bounds form controls, which WCAG 1.4.11 does require to reach 3:1.
  // The hairline is the system's ONLY separation device — shadows were removed
  // deliberately. Almost every rule is drawn on a panel (Card/Table are
  // bg-surface, TableHead and the proof-band strip are bg-muted), so checking it
  // against the canvas alone measures the one pair that rarely occurs.
  it.each(['background', 'surface', 'muted'] as const)(
    'the decorative hairline is visible against %s',
    (against) => {
      expect(contrastRatio(t.border, t[against])).toBeGreaterThanOrEqual(1.25)
    },
  )

  it('control borders reach 3:1 against background', () => {
    expect(contrastRatio(t.borderStrong, t.background)).toBeGreaterThanOrEqual(3)
  })

  it('control borders reach 3:1 against surface', () => {
    expect(contrastRatio(t.borderStrong, t.surface)).toBeGreaterThanOrEqual(3)
  })

  // These are rendered as small text, not as graphical objects: StatusChip is
  // text-xs, ChannelRow's counts are text-xs, every error message uses
  // text-state-failed. Body text owes 4.5:1.
  it.each(STATE_TOKENS)('%s reaches 4.5:1 on every surface it sits on', (token) => {
    for (const against of ['background', 'surface', 'muted'] as const) {
      expect(contrastRatio(t[token], t[against])).toBeGreaterThanOrEqual(4.5)
    }
  })

  it.each(CHANNEL_TOKENS)('%s reaches 4.5:1 on every surface it sits on', (token) => {
    for (const against of ['background', 'surface', 'muted'] as const) {
      expect(contrastRatio(t[token], t[against])).toBeGreaterThanOrEqual(4.5)
    }
  })

  // Channel colours are told apart by hue, not luminance — cyan and amber sit at
  // nearly the same luminance, so a contrast-ratio assertion here would be
  // measuring the wrong thing and would fail a perfectly legible palette.
  // Distinctness is all this can honestly check; hue separation is a visual review item.
  it('gives each channel its own colour', () => {
    const values = CHANNEL_TOKENS.map((k) => t[k].toLowerCase())
    expect(new Set(values).size).toBe(CHANNEL_TOKENS.length)
  })
})
