import axios from 'axios'
import { getStoredAuth, clearStoredAuth } from './auth-storage'

// In dev, vite.config.ts proxies /api -> http://localhost:3001 (stripping the /api prefix),
// so this stays same-origin and avoids CORS entirely. Override via VITE_API_BASE_URL for a
// real deployment where there's no dev proxy to rely on.
const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

export const apiClient = axios.create({ baseURL: BASE_URL })

apiClient.interceptors.request.use((config) => {
  const auth = getStoredAuth()
  if (auth?.apiKey) {
    config.headers.Authorization = `Bearer ${auth.apiKey}`
  }
  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      // The stored key is invalid/expired/revoked — no point holding onto it.
      clearStoredAuth()
      if (location.pathname !== '/connect') location.assign('/connect')
    }
    return Promise.reject(error)
  },
)
