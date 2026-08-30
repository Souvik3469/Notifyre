import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { Layout } from '@/components/layout'
import { ProtectedRoute } from '@/components/protected-route'
import { RequireProject } from '@/components/require-project'
import { LandingPage } from '@/routes/landing-page'
import { LoginPage } from '@/routes/login-page'
import { NotificationsPage } from '@/routes/notifications-page'
import { NotificationDetailPage } from '@/routes/notification-detail-page'
import { AnalyticsPage } from '@/routes/analytics-page'
import { TemplatesPage } from '@/routes/templates-page'
import { TemplateFormPage } from '@/routes/template-form-page'
import { PreferencesPage } from '@/routes/preferences-page'
import { SettingsPage } from '@/routes/settings-page'
import { StatusPage } from '@/routes/status-page'

function HomeRoute() {
  const { user, isLoading } = useAuth()
  if (isLoading) return null
  return user ? <Navigate to="/notifications" replace /> : <LandingPage />
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRoute />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/status" element={<StatusPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<RequireProject />}>
          <Route element={<Layout />}>
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/notifications/:id" element={<NotificationDetailPage />} />
            <Route path="/templates" element={<TemplatesPage />} />
            <Route path="/templates/new" element={<TemplateFormPage />} />
            <Route path="/templates/:id" element={<TemplateFormPage />} />
            <Route path="/preferences" element={<PreferencesPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  )
}
