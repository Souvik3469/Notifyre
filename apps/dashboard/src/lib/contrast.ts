/**
 * WCAG 2.x contrast ratio between two sRGB hex colours.
 *
 * Used by the token contrast gate (`tokens.spec.ts`) to keep both themes at AA.
 * Kept dependency-free and side-effect-free so it can run in the test environment
 * without a DOM.
 */

function expandHex(hex: string): string {
  const raw = hex.trim().replace(/^#/, '')
  if (raw.length === 3) {
    return raw
      .split('')
      .map((c) => c + c)
      .join('')
  }
  if (raw.length === 8) return raw.slice(0, 6)
  return raw
}

function channelLuminance(value: number): number {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

export function relativeLuminance(hex: string): number {
  const expanded = expandHex(hex)
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    throw new Error(`Not a hex colour: ${hex}`)
  }
  const r = channelLuminance(parseInt(expanded.slice(0, 2), 16))
  const g = channelLuminance(parseInt(expanded.slice(2, 4), 16))
  const b = channelLuminance(parseInt(expanded.slice(4, 6), 16))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(hexA: string, hexB: string): number {
  const a = relativeLuminance(hexA)
  const b = relativeLuminance(hexB)
  const lighter = Math.max(a, b)
  const darker = Math.min(a, b)
  return (lighter + 0.05) / (darker + 0.05)
}
