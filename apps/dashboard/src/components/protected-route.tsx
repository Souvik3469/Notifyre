import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'

export function ProtectedRoute() {
  const { auth } = useAuth()
  if (!auth) return <Navigate to="/connect" replace />
  return <Outlet />
}
