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

// Node 25 exposes a global `localStorage` that is only functional when the process is started
// with a valid `--localstorage-file`. Under vitest it shadows jsdom's implementation and its
// methods are absent, so `readStoredTheme` (hooks/use-theme.tsx) throws on mount. Replace it with
// a working in-memory store when the global is present but unusable.
if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
  const store = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size
      },
    },
  })
}
