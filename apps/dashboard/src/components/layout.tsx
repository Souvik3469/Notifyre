import { Link, NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return isActive
    ? 'text-sm font-medium text-indigo-600'
    : 'text-sm font-medium text-gray-500 hover:text-gray-900'
}

export function Layout() {
  const { auth, disconnect } = useAuth()

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-8">
            <span className="text-lg font-semibold text-gray-900">Notifyre</span>
            <nav className="flex gap-6">
              <NavLink to="/notifications" className={navLinkClass}>
                Notifications
              </NavLink>
              <NavLink to="/templates" className={navLinkClass}>
                Templates
              </NavLink>
              <NavLink to="/preferences" className={navLinkClass}>
                Preferences
              </NavLink>
              <NavLink to="/analytics" className={navLinkClass}>
                Analytics
              </NavLink>
              <NavLink to="/settings" className={navLinkClass}>
                Settings
              </NavLink>
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/status" className="text-sm text-gray-500 hover:text-gray-900">
              Status
            </Link>
            {auth?.projectName && <span className="text-sm text-gray-500">{auth.projectName}</span>}
            <button
              type="button"
              onClick={disconnect}
              className="text-sm text-gray-500 hover:text-gray-900"
            >
              Disconnect
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <Outlet />
      </main>
    </div>
  )
}
