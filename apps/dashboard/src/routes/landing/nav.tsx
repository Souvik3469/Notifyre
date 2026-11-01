import { Link } from 'react-router-dom'
import { Moon, Sun } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { useTheme } from '@/hooks/use-theme'
import { Button, buttonVariants } from '@/components/ui'

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
    >
      {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  )
}

export function LandingNav() {
  const { user, isLoading } = useAuth()

  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-15 max-w-6xl items-center justify-between px-6 py-3">
        <span className="flex items-center gap-2.5 text-base font-semibold tracking-tight text-foreground">
          <span className="h-2 w-2 rounded-full bg-accent" aria-hidden />
          Notifyre
        </span>

        <nav className="hidden items-center gap-7 text-sm text-muted-foreground md:flex">
          <a href="#pipeline" className="hover:text-foreground">
            How it works
          </a>
          <a href="#features" className="hover:text-foreground">
            Features
          </a>
          <a href="#quickstart" className="hover:text-foreground">
            Quickstart
          </a>
          <a href="#agents" className="hover:text-foreground">
            Agents
          </a>
          <Link to="/status" className="hover:text-foreground">
            Status
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          {isLoading ? null : user ? (
            <Link to="/notifications" className={buttonVariants({ size: 'sm' })}>
              Go to dashboard
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                Log in
              </Link>
              <Link to="/login" className={buttonVariants({ size: 'sm' })}>
                Get started
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
