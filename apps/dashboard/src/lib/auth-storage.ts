// Dashboard auth is API-key based, not a real session — see docs/decision-log.md's
// 2026-08-15 entry for why. The key (and whatever project info we happen to have)
// just lives in localStorage; every request attaches it as a Bearer token.

const STORAGE_KEY = 'notifyre.auth'

export interface StoredAuth {
  apiKey: string
  projectId?: string
  projectName?: string
}

export function getStoredAuth(): StoredAuth | null {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as StoredAuth
  } catch {
    return null
  }
}

export function setStoredAuth(auth: StoredAuth): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(auth))
}

export function clearStoredAuth(): void {
  localStorage.removeItem(STORAGE_KEY)
}
