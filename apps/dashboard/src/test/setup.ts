import '@testing-library/jest-dom/vitest'

// jsdom doesn't implement matchMedia — ThemeProvider (hooks/use-theme.tsx) calls it on mount to
// resolve the "system" theme, so any test rendering a tree that includes it needs this stub.
if (!window.matchMedia) {
  window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
}
