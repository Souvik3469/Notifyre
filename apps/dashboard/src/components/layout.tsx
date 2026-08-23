import { Link, NavLink, Outlet } from 'react-router-dom'
import { Moon, Sun } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { useTheme } from '@/hooks/use-theme'
import { ProjectSwitcher } from '@/components/project-switcher'
import { Button } from '@/components/ui'

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return isActive
    ? 'text-sm font-medium text-accent'
    : 'text-sm font-medium text-muted-foreground hover:text-foreground'
}

export function Layout() {
  const { logout } = useAuth()
  const { resolvedTheme, setTheme } = useTheme()

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-8">
            <span className="text-lg font-semibold text-foreground">Notifyre</span>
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
            <Link to="/status" className="text-sm text-muted-foreground hover:text-foreground">
              Status
            </Link>
            <ProjectSwitcher />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            >
              {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <button
              type="button"
              onClick={() => void logout()}
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              Log out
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
