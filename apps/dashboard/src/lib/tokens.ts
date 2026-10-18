/**
 * The design system's colour tokens, as typed constants.
 *
 * Components read colours through the CSS custom properties defined in
 * `index.css` — never by importing this module. It exists so the contrast gate
 * in `tokens.spec.ts` has something to assert on, and so the two files cannot
 * drift silently: `index.css` is written from these values.
 *
 * Dark is the canonical rendering. Light is a peer, not an inherit — see
 * docs/superpowers/specs/2026-10-18-notifyre-ui-redesign-design.md.
 */

export type TokenName =
  | 'background'
  | 'foreground'
  | 'surface'
  | 'muted'
  | 'mutedForeground'
  | 'border'
  | 'borderStrong'
  | 'accent'
  | 'accentHover'
  | 'accentForeground'
  | 'channelEmail'
  | 'channelInapp'
  | 'channelDigest'
  | 'stateQueued'
  | 'stateSending'
  | 'stateDelivered'
  | 'stateFailed'

export const DARK_TOKENS: Record<TokenName, string> = {
  background: '#000000',
  foreground: '#F2F5F8',
  surface: '#0B0E13',
  muted: '#141922',
  mutedForeground: '#8A94A3',
  border: '#1C212B',
  borderStrong: '#6E7887',
  accent: '#3BE0FF',
  accentHover: '#7CEBFF',
  accentForeground: '#001018',
  channelEmail: '#3BE0FF',
  channelInapp: '#C77DFF',
  channelDigest: '#FFD166',
  stateQueued: '#8B93A1',
  stateSending: '#FFC24D',
  stateDelivered: '#5BE49B',
  stateFailed: '#FF6B5E',
}

export const LIGHT_TOKENS: Record<TokenName, string> = {
  background: '#FFFFFF',
  foreground: '#10131A',
  surface: '#F7F8FA',
  muted: '#EEF1F4',
  mutedForeground: '#525A68',
  border: '#D2D8E0',
  borderStrong: '#767E8B',
  accent: '#0B5FBE',
  accentHover: '#094C98',
  accentForeground: '#FFFFFF',
  channelEmail: '#0B5FBE',
  channelInapp: '#7A3EA8',
  channelDigest: '#8A5A00',
  stateQueued: '#5C6473',
  stateSending: '#8A5A00',
  stateDelivered: '#0B6B4C',
  stateFailed: '#B5302A',
}
