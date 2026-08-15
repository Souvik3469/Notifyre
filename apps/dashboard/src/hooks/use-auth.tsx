import { createContext, useContext, useState, useCallback, type ReactNode } from 'react'
import { getStoredAuth, setStoredAuth, clearStoredAuth, type StoredAuth } from '@/lib/auth-storage'

interface AuthContextValue {
  auth: StoredAuth | null
  connect: (auth: StoredAuth) => void
  disconnect: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<StoredAuth | null>(() => getStoredAuth())

  const connect = useCallback((newAuth: StoredAuth) => {
    setStoredAuth(newAuth)
    setAuth(newAuth)
  }, [])

  const disconnect = useCallback(() => {
    clearStoredAuth()
    setAuth(null)
  }, [])

  return <AuthContext.Provider value={{ auth, connect, disconnect }}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}
