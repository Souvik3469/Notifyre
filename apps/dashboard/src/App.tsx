import { Routes, Route, Navigate } from 'react-router-dom'
import { Layout } from '@/components/layout'
import { ProtectedRoute } from '@/components/protected-route'
import { ConnectPage } from '@/routes/connect-page'
import { NotificationsPage } from '@/routes/notifications-page'
import { NotificationDetailPage } from '@/routes/notification-detail-page'
import { AnalyticsPage } from '@/routes/analytics-page'
import { TemplatesPage } from '@/routes/templates-page'
import { TemplateFormPage } from '@/routes/template-form-page'

export function App() {
  return (
    <Routes>
      <Route path="/connect" element={<ConnectPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/" element={<Navigate to="/notifications" replace />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/notifications/:id" element={<NotificationDetailPage />} />
          <Route path="/templates" element={<TemplatesPage />} />
          <Route path="/templates/new" element={<TemplateFormPage />} />
          <Route path="/templates/:id" element={<TemplateFormPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
        </Route>
      </Route>
    </Routes>
  )
}
