import { Link } from 'react-router-dom'
import { ArrowRight, Check } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { buttonVariants } from '@/components/ui'

export function FinalCta() {
  const { user } = useAuth()

  return (
    <section className="border-t border-border">
      <div className="mx-auto max-w-2xl px-6 py-16 text-center md:py-20">
        <h2 className="text-2xl leading-tight font-semibold tracking-[var(--tracking-display)] text-foreground sm:text-3xl">
          {user ? 'Pick up right where you left off.' : 'Ready to ship real-time notifications?'}
        </h2>
        <p className="mt-4 text-muted-foreground">
          {user
            ? 'Your projects, API keys, and delivery logs are waiting in the dashboard.'
            : 'Create a project and get an API key in under a minute.'}
        </p>
        <div className="mt-8 flex justify-center">
          <Link to={user ? '/notifications' : '/login'} className={buttonVariants({ size: 'md' })}>
            {user ? 'Go to dashboard' : 'Get started free'}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        {!user && (
          <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {['Free to start', 'No credit card required', 'Test mode by default'].map((item) => (
              <li key={item} className="flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-accent" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

export function Footer() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 sm:flex-row">
        <span className="text-sm font-semibold text-foreground">Notifyre</span>
        <p className="text-sm text-muted-foreground">Notification infrastructure, as a service.</p>
        <Link to="/status" className="text-sm text-muted-foreground hover:text-foreground">
          System status
        </Link>
      </div>
    </footer>
  )
}
