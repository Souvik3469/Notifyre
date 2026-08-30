import { Link } from 'react-router-dom'
import {
  Bell,
  BarChart3,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
  FolderKanban,
  Moon,
  Sun,
  ArrowRight,
  Check,
} from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { useTheme } from '@/hooks/use-theme'
import { Button, Card, buttonVariants } from '@/components/ui'
import { cn } from '@/lib/cn'

const FEATURES = [
  {
    icon: Bell,
    title: 'Real-time in-app bell',
    description:
      'A WebSocket-powered notification bell your customers embed with one <script> tag — no polling, no missed events.',
  },
  {
    icon: SlidersHorizontal,
    title: 'Preference-aware routing',
    description:
      'Per-user, per-channel, per-type rules decide where a notification goes — and whether it goes instantly or in a digest.',
  },
  {
    icon: ShieldCheck,
    title: 'Dedup & rate limiting built in',
    description:
      'Idempotency keys stop duplicate sends at the door. Redis-backed limits protect every project from noisy neighbors.',
  },
  {
    icon: Layers,
    title: 'Digest batching',
    description:
      'Bundle a burst of individual notifications into one periodic summary instead of flooding an inbox.',
  },
  {
    icon: BarChart3,
    title: 'Delivery analytics',
    description:
      'Every state transition — queued, sending, delivered, failed — logged and queryable from day one.',
  },
  {
    icon: FolderKanban,
    title: 'Multi-project, one account',
    description:
      'Run separate API keys and delivery settings for every app you ship, switchable from a single dashboard.',
  },
]

const STEPS = [
  { title: 'Get an API key', description: 'Sign up and create a project — a key is issued immediately.' },
  { title: 'Send a notification', description: 'One call to the SDK or REST API, from any backend.' },
  { title: 'We route it', description: 'Preferences, dedup, and rate limits are checked before anything sends.' },
  { title: 'It arrives', description: 'Live in the in-app bell, or delivered by email — tracked either way.' },
]

const CODE_SNIPPET = `import { Notifyre } from '@notifyre/sdk'

const notifyre = new Notifyre({ apiKey: process.env.NOTIFYRE_API_KEY })

await notifyre.notifications.send({
  userId: 'usr_123',
  type: 'order.shipped',
  channels: ['email', 'inapp'],
  data: { orderNumber: '#1234' },
})`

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

function Nav() {
  const { user, isLoading } = useAuth()

  return (
    <header className="border-b border-border bg-surface/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <span className="text-lg font-semibold text-foreground">Notifyre</span>
        <nav className="hidden items-center gap-8 md:flex">
          <a href="#features" className="text-sm text-muted-foreground hover:text-foreground">
            Features
          </a>
          <a href="#how-it-works" className="text-sm text-muted-foreground hover:text-foreground">
            How it works
          </a>
          <Link to="/status" className="text-sm text-muted-foreground hover:text-foreground">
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
                className="text-sm font-medium text-muted-foreground hover:text-foreground"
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

function MockNotification({ title, time, unread }: { title: string; time: string; unread?: boolean }) {
  return (
    <div className="flex items-start gap-3 border-b border-border px-4 py-3 last:border-b-0">
      <span
        className={cn(
          'mt-1.5 h-2 w-2 shrink-0 rounded-full',
          unread ? 'bg-accent' : 'bg-transparent',
        )}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground">{time}</p>
      </div>
    </div>
  )
}

function HeroBellMockup() {
  return (
    <Card className="w-full max-w-sm overflow-hidden py-0 shadow-lg">
      <div className="flex items-center justify-between border-b border-border bg-muted/50 px-4 py-3">
        <span className="text-sm font-semibold text-foreground">Notifications</span>
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-xs font-medium text-accent-foreground">
          3
        </span>
      </div>
      <div>
        <MockNotification title="Your order #1234 has shipped" time="Just now" unread />
        <MockNotification title="New comment on your ticket" time="2 min ago" unread />
        <MockNotification title="Weekly digest: 12 updates" time="1 hour ago" unread />
        <MockNotification title="Payment received — $49.00" time="Yesterday" />
      </div>
    </Card>
  )
}

function Hero() {
  const { user } = useAuth()

  return (
    <section className="relative overflow-hidden">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[480px] bg-[radial-gradient(ellipse_at_top,_var(--accent)_0%,_transparent_60%)] opacity-[0.08]"
        aria-hidden
      />
      <div className="mx-auto grid max-w-6xl gap-12 px-6 py-20 md:grid-cols-2 md:items-center md:py-28">
        <div>
          <span className="inline-flex items-center rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted-foreground">
            Notification infrastructure, as a service
          </span>
          <h1 className="mt-6 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            One API call.
            <br />
            Every channel. Delivered instantly.
          </h1>
          <p className="mt-6 max-w-md text-lg text-muted-foreground">
            Notifyre routes your notifications to email and in-app — with queuing, retries,
            deduplication, and preference-aware delivery built in. No infrastructure to run.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link to={user ? '/notifications' : '/login'} className={buttonVariants({ size: 'md' })}>
              {user ? 'Go to dashboard' : 'Get started free'}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="#how-it-works"
              className="text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              See how it works
            </a>
          </div>
        </div>
        <div className="flex justify-center md:justify-end">
          <HeroBellMockup />
        </div>
      </div>
    </section>
  )
}

function CodeSection() {
  return (
    <section className="mx-auto max-w-6xl px-6 py-20">
      <div className="grid gap-10 md:grid-cols-2 md:items-center">
        <div>
          <h2 className="text-3xl font-semibold tracking-tight text-foreground">
            Three lines to your first notification
          </h2>
          <p className="mt-4 text-muted-foreground">
            No queues to provision, no WebSocket server to run. Send from any backend with the
            Node.js SDK, and Notifyre handles the rest — dedup, retries, and delivery tracking
            included.
          </p>
        </div>
        <Card className="overflow-hidden bg-[#0d1117] p-0 dark:bg-black/40">
          <pre className="overflow-x-auto p-5 text-sm leading-relaxed">
            <code className="font-mono text-slate-200">{CODE_SNIPPET}</code>
          </pre>
        </Card>
      </div>
    </section>
  )
}

function Features() {
  return (
    <section id="features" className="border-t border-border bg-muted/30 py-20">
      <div className="mx-auto max-w-6xl px-6">
        <h2 className="max-w-lg text-3xl font-semibold tracking-tight text-foreground">
          Everything a notification system needs, none of it to build yourself.
        </h2>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <Card key={feature.title} className="p-6">
              <feature.icon className="h-5 w-5 text-accent" />
              <h3 className="mt-4 text-base font-semibold text-foreground">{feature.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{feature.description}</p>
            </Card>
          ))}
        </div>
      </div>
    </section>
  )
}

function HowItWorks() {
  return (
    <section id="how-it-works" className="mx-auto max-w-6xl px-6 py-20">
      <h2 className="text-3xl font-semibold tracking-tight text-foreground">How it works</h2>
      <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((step, index) => (
          <div key={step.title}>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">
              {index + 1}
            </span>
            <h3 className="mt-4 text-base font-semibold text-foreground">{step.title}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{step.description}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function FinalCta() {
  const { user } = useAuth()

  return (
    <section className="border-t border-border bg-muted/30 py-20">
      <div className="mx-auto max-w-2xl px-6 text-center">
        <h2 className="text-3xl font-semibold tracking-tight text-foreground">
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
                <Check className="h-3.5 w-3.5 text-accent" />
                {item}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function Footer() {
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

export function LandingPage() {
  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <Hero />
      <CodeSection />
      <Features />
      <HowItWorks />
      <FinalCta />
      <Footer />
    </div>
  )
}
