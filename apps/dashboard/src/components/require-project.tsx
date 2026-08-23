import { Outlet } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { CreateProjectPage } from '@/routes/create-project-page'

// Nested inside ProtectedRoute, so `user` is already guaranteed here — this only gates on
// whether that user has created a project yet.
export function RequireProject() {
  const { project, isLoading } = useAuth()
  if (isLoading) return null
  if (!project) return <CreateProjectPage />
  return <Outlet />
}
