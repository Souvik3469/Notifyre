import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { Moon, Sun, Menu, X, Bell, FileText, SlidersHorizontal, BarChart3, Settings, Activity } from 'lucide-react'
import { useTheme } from '@/hooks/use-theme'
import { ProjectSwitcher } from '@/components/project-switcher'
import { ProfileMenu } from '@/components/profile-menu'
import { Button } from '@/components/ui'
import { cn } from '@/lib/cn'

const SECTIONS = [
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/templates', label: 'Templates', icon: FileText },
  { to: '/preferences', label: 'Preferences', icon: SlidersHorizontal },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
]

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return cn(
    'flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-sm font-medium transition-colors',
    isActive
      ? 'bg-muted text-foreground'
      : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
  )
}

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

export function Layout() {
  const [navOpen, setNavOpen] = useState(false)
  // Below lg the drawer is a modal surface: it must not be reachable while
  // closed, and Escape must dismiss it.
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches,
  )
  const toggleRef = useRef<HTMLButtonElement>(null)
  const navRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)')
    const onChange = () => setIsDesktop(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  // Navigating on a phone closes the drawer, or the new page sits behind it.
  // Done on the click rather than in an effect on the location: the click is
  // the event, and an effect there would re-render on every navigation.
  const closeNav = () => setNavOpen(false)

  // Escape dismisses, and focus returns to the control that opened it — without
  // this the only way back out is to tab through the whole drawer.
  useEffect(() => {
    if (!navOpen) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setNavOpen(false)
      toggleRef.current?.focus()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [navOpen])

  // Move focus into the drawer on open, so the next Tab is a nav link rather
  // than the header controls sitting above the scrim.
  useEffect(() => {
    if (!navOpen) return
    navRef.current?.querySelector<HTMLAnchorElement>('a')?.focus()
  }, [navOpen])

  // Stop the page behind the scrim scrolling under a touch.
  useEffect(() => {
    if (!navOpen || isDesktop) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [navOpen, isDesktop])

  const navHidden = !isDesktop && !navOpen

  return (
    <div className="min-h-screen bg-background">
      {/* Top bar: brand, project, account. Narrow screens also get the nav toggle. */}
      <header className="sticky top-0 z-30 border-b border-border bg-background">
        <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
          <Button
            type="button"
            ref={toggleRef}
            variant="ghost"
            size="sm"
            className="lg:hidden"
            aria-label={navOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={navOpen}
            aria-controls="app-sections"
            onClick={() => setNavOpen((open) => !open)}
          >
            {navOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </Button>

          <Link to="/" className="flex items-center gap-2.5 text-base font-semibold tracking-tight text-foreground">
            <span className="h-2 w-2 rounded-full bg-accent" aria-hidden />
            Notifyre
          </Link>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <ProjectSwitcher />
            <ThemeToggle />
            <ProfileMenu />
          </div>
        </div>
      </header>

      <div className="flex">
        {/* Scrim, so a tap outside the drawer closes it. */}
        {navOpen && (
          <div
            className="fixed inset-0 top-14 z-10 bg-background/70 lg:hidden"
            onClick={closeNav}
            aria-hidden
          />
        )}

        <nav
          ref={navRef}
          id="app-sections"
          aria-label="Sections"
          inert={navHidden || undefined}
          className={cn(
            'fixed top-14 bottom-0 left-0 z-20 w-60 shrink-0 overflow-y-auto border-r border-border bg-background px-3 py-5',
            'transition-transform lg:sticky lg:top-14 lg:h-[calc(100svh-3.5rem)] lg:translate-x-0',
            navOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <ul className="space-y-1">
            {SECTIONS.map((section) => (
              <li key={section.to}>
                <NavLink to={section.to} className={navLinkClass} onClick={closeNav}>
                  <section.icon className="h-4 w-4 shrink-0" aria-hidden />
                  {section.label}
                </NavLink>
              </li>
            ))}
          </ul>

          <div className="mt-6 border-t border-border pt-4">
            <NavLink to="/status" className={navLinkClass} onClick={closeNav}>
              <Activity className="h-4 w-4 shrink-0" aria-hidden />
              Status
            </NavLink>
          </div>
        </nav>

        <main className="min-w-0 flex-1 px-4 py-8 sm:px-6 lg:px-10">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
