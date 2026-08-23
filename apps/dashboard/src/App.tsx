import { Routes, Route, Navigate } from 'react-router-dom'
import { Layout } from '@/components/layout'
import { ProtectedRoute } from '@/components/protected-route'
import { RequireProject } from '@/components/require-project'
import { LoginPage } from '@/routes/login-page'
import { NotificationsPage } from '@/routes/notifications-page'
import { NotificationDetailPage } from '@/routes/notification-detail-page'
import { AnalyticsPage } from '@/routes/analytics-page'
import { TemplatesPage } from '@/routes/templates-page'
import { TemplateFormPage } from '@/routes/template-form-page'
import { PreferencesPage } from '@/routes/preferences-page'
import { SettingsPage } from '@/routes/settings-page'
import { StatusPage } from '@/routes/status-page'

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/status" element={<StatusPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<RequireProject />}>
          <Route element={<Layout />}>
            <Route path="/" element={<Navigate to="/notifications" replace />} />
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
