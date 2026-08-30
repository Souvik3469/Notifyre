import axios from 'axios'

// In dev, vite.config.ts proxies /api -> http://localhost:3001 (stripping the /api prefix),
// so this stays same-origin and avoids CORS entirely. Override via VITE_API_BASE_URL for a
// real deployment where there's no dev proxy to rely on.
export const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

// withCredentials so the httpOnly session cookie rides along on every request — the
// dashboard never holds the session itself, the browser does.
export const apiClient = axios.create({ baseURL: BASE_URL, withCredentials: true })

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    // A 401 from /auth/me just means "not logged in" — expected on every public page (/, /status)
    // for a logged-out visitor, not a reason to force-navigate. Only an authenticated-route call
    // 401ing (session expired mid-use) should hard-redirect; ProtectedRoute already handles the
    // "never logged in" case declaratively via React Router.
    const isMeCheck = axios.isAxiosError(error) && error.config?.url?.includes('/auth/me')
    if (axios.isAxiosError(error) && error.response?.status === 401 && !isMeCheck) {
      if (location.pathname !== '/login') location.assign('/login')
    }
    return Promise.reject(error)
  },
)
