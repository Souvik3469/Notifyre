import axios from 'axios'

// In dev, vite.config.ts proxies /api -> http://localhost:3001 (stripping the /api prefix),
// so this stays same-origin and avoids CORS entirely. Override via VITE_API_BASE_URL for a
// real deployment where there's no dev proxy to rely on.
const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

// withCredentials so the httpOnly session cookie rides along on every request — the
// dashboard never holds the session itself, the browser does.
export const apiClient = axios.create({ baseURL: BASE_URL, withCredentials: true })

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      if (location.pathname !== '/login') location.assign('/login')
    }
    return Promise.reject(error)
  },
)
